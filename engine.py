"""One SQLite writer and a single async consumer. One lease per graph step."""

import asyncio
import json
import sqlite3
import time
import uuid
from functools import partial
from typing import TypedDict

from langgraph.graph import StateGraph, START, END
from langgraph.types import Command
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from fastapi import HTTPException

from operations import Blocked, CreditPause, Fault, operate
from spec import SystemSpec, default_spec

TERMINAL = ("done", "stopped", "dlq")


def now():
    return int(time.time() * 1000)


class State(TypedDict):
    company: str
    payload: dict


def route(spec, index, state):
    """Resolve only forward, declared conditions on the persisted input."""
    payload = state["payload"]
    checks = {
        "always": True,
        "has_roles": bool(payload.get("roles")),
        "missing_roles": not payload.get("roles"),
        "linkedin_only": payload.get("linkedin_only") is True,
    }
    return next((node.id for node in spec.nodes[index + 1 :] if checks[node.when]), END)


def compile_graph(spec: SystemSpec, saver):
    graph = StateGraph(State)
    for n in spec.nodes:
        graph.add_node(n.id, partial(operate, n))
    graph.add_edge(START, spec.nodes[0].id)
    for i, n in enumerate(spec.nodes):
        if i + 1 == len(spec.nodes):
            graph.add_edge(n.id, END)
        elif spec.nodes[i + 1].when == "always":
            graph.add_edge(n.id, spec.nodes[i + 1].id)
        else:
            choices = []
            for target in spec.nodes[i + 1 :]:
                choices.append(target.id)
                if target.when == "always":
                    break
            graph.add_conditional_edges(n.id, partial(route, spec, i), choices)
    return graph.compile(checkpointer=saver, interrupt_after="*")


DDL = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS systems(id TEXT PRIMARY KEY,spec TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS versions(id TEXT,revision INTEGER,spec TEXT,PRIMARY KEY(id,revision));
CREATE TABLE IF NOT EXISTS sessions(
 id TEXT PRIMARY KEY,system_id TEXT,company TEXT,spec TEXT,ts INTEGER,status TEXT,step INTEGER,
 request_key TEXT,decision TEXT,UNIQUE(system_id,request_key));
CREATE TABLE IF NOT EXISTS jobs(
 id INTEGER PRIMARY KEY,run_id TEXT,node TEXT,kind TEXT CHECK(kind IN
 ('signal','enrich','research','draft','review','send','log-reply','book-call','follow-up','stop')),
 idempotency_key TEXT UNIQUE,status TEXT,attempts INTEGER DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 dlq_reason TEXT);
CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,run_id TEXT,ts INTEGER,node TEXT,type TEXT,data TEXT);
CREATE INDEX IF NOT EXISTS events_run ON events(run_id,seq);
CREATE TABLE IF NOT EXISTS runs(seq INTEGER PRIMARY KEY,run_id TEXT,node TEXT,prompt_ver INTEGER,
 cost_usd REAL,state_patch TEXT,ts INTEGER,UNIQUE(run_id,node));
CREATE TRIGGER IF NOT EXISTS immutable_runs BEFORE UPDATE ON runs BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER IF NOT EXISTS preserve_runs BEFORE DELETE ON runs BEGIN SELECT RAISE(ABORT,'append only'); END;
"""


class Engine:
    def __init__(self, path, saver: AsyncSqliteSaver):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(DDL)
        self.saver = saver
        self.wake = asyncio.Event()
        self.active = None
        with self.db:
            if not self.one("SELECT id FROM systems WHERE id='pipey'"):
                self.save(default_spec(), create=True)
            # A restart never silently continues active work. Reconcile a committed
            # checkpoint before consuming a lease again.
            for job in self.db.execute(
                "SELECT * FROM jobs WHERE status='running'"
            ).fetchall():
                self.transition(
                    job,
                    "paused",
                    "restart",
                    message="Worker restarted. Resume to reconcile the checkpoint.",
                )
        self.wake.set()

    def one(self, sql, *args):
        return self.db.execute(sql, args).fetchone()

    def spec(self, sid):
        row = self.one("SELECT spec FROM systems WHERE id=?", sid)
        if not row:
            raise HTTPException(404, "Unknown system.")
        return SystemSpec.model_validate_json(row[0])

    def save(self, spec, create=False):
        sid = spec.workspace_id
        if create:
            if self.one("SELECT id FROM systems WHERE id=?", sid):
                raise HTTPException(409, "Choose a different system name.")
        else:
            current = self.spec(sid)
            if current.revision != spec.revision:
                raise HTTPException(409, "Configuration changed. Reload first.")
            previous = {n.id: n for n in current.nodes}
            for n in spec.nodes:
                old = previous.get(n.id)
                n.prompt_ver = (
                    old.prompt_ver + int(old.prompt != n.prompt) if old else 1
                )
            spec.revision += 1
        raw = spec.model_dump_json()
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO systems VALUES(?,?)", (sid, raw))
            self.db.execute(
                "INSERT INTO versions VALUES(?,?,?)", (sid, spec.revision, raw)
            )
        return spec

    def session(self, rid):
        row = self.one("SELECT * FROM sessions WHERE id=?", rid)
        if not row:
            raise HTTPException(404, "Run not found.")
        return row

    def event(self, rid, node, kind, **data):
        self.db.execute(
            "INSERT INTO events(run_id,ts,node,type,data) VALUES(?,?,?,?,?)",
            (rid, now(), node, kind, json.dumps(data)),
        )

    def events(self, rid, after=0):
        return [
            dict(
                seq=r["seq"],
                ts=r["ts"],
                node=r["node"],
                type=r["type"],
                **json.loads(r["data"]),
            )
            for r in self.db.execute(
                "SELECT * FROM events WHERE run_id=? AND seq>? ORDER BY seq",
                (rid, after),
            )
        ]

    def enqueue(self, rid, n):
        self.db.execute(
            "INSERT INTO jobs(run_id,node,kind,idempotency_key,status) VALUES(?,?,?,?,?)",
            (
                rid,
                n.id,
                "research" if n.op == "note" else n.op,
                rid + "/" + n.id,
                "queued",
            ),
        )
        self.wake.set()

    def start(self, sid, request):
        spec = self.spec(sid)
        key = request.idempotency_key
        existing = self.one(
            "SELECT id,company FROM sessions WHERE system_id=? AND request_key=?",
            sid,
            key,
        )
        if existing:
            if existing["company"] != request.company:
                raise HTTPException(409, "Idempotency key reused.")
            return {"id": existing["id"]}
        rid = uuid.uuid4().hex
        with self.db:
            self.db.execute(
                "INSERT INTO sessions VALUES(?,?,?,?,?,?,?,?,NULL)",
                (
                    rid,
                    sid,
                    request.company,
                    spec.model_dump_json(),
                    now(),
                    "queued",
                    request.step,
                    key,
                ),
            )
            self.enqueue(rid, spec.nodes[0])
            self.event(
                rid,
                spec.nodes[0].id,
                "queued",
                status="queued",
                company=request.company,
            )
        return {"id": rid}

    def transition(self, job, status, kind, **fields):
        rid = job["run_id"]
        self.db.execute("UPDATE sessions SET status=? WHERE id=?", (status, rid))
        self.db.execute(
            "UPDATE jobs SET status=?,dlq_reason=? WHERE id=?",
            (status, fields.get("message") if status == "dlq" else None, job["id"]),
        )
        self.event(rid, job["node"], kind, status=status, **fields)

    def control(self, rid, action, decision=None):
        row = self.session(rid)
        status = row["status"]
        job = self.one(
            "SELECT * FROM jobs WHERE run_id=? ORDER BY id DESC LIMIT 1", rid
        )
        if status in TERMINAL:
            raise HTTPException(409, "Run already closed.")
        with self.db:
            if action == "stop":
                self.transition(job, "stopped", "stop", message="Stopped by operator.")
                if self.active and self.active[0] == rid:
                    self.active[1].cancel()
            elif action == "pause" and status in ("queued", "running"):
                if status == "queued":
                    self.transition(job, "paused", "pause")
                else:
                    self.db.execute("UPDATE sessions SET step=1 WHERE id=?", (rid,))
                    self.event(
                        rid, job["node"], "pausing", message="Pausing after this node."
                    )
            elif (
                action in ("step", "resume") and status in ("paused", "credit_pause")
            ) or (
                action == "approve"
                and status == "waiting_approval"
                and decision is not None
            ):
                if action == "approve":
                    self.db.execute(
                        "UPDATE sessions SET decision=? WHERE id=?",
                        (json.dumps(decision), rid),
                    )
                else:
                    self.db.execute(
                        "UPDATE sessions SET step=? WHERE id=?", (action == "step", rid)
                    )
                self.transition(job, "queued", action)
                self.wake.set()
            else:
                raise HTTPException(409, "Action unavailable in this run state.")
        return {"id": rid}

    def finish(self, job, spec, n, state):
        i = spec.nodes.index(n)
        output = state.values["payload"]
        target = route(spec, i, state.values)
        if tuple(state.next) != (() if target == END else (target,)):
            raise Blocked("Checkpoint and job disagree.")
        rid = job["run_id"]
        self.db.execute(
            "INSERT INTO runs(run_id,node,prompt_ver,cost_usd,state_patch,ts) VALUES(?,?,?,?,?,?)",
            (rid, n.id, n.prompt_ver, 0, json.dumps(output), now()),
        )
        self.event(
            rid, n.id, "state", patch=output, cost_usd=0, prompt_ver=n.prompt_ver
        )
        self.db.execute("UPDATE jobs SET status='done' WHERE id=?", (job["id"],))
        self.db.execute("UPDATE sessions SET decision=NULL WHERE id=?", (rid,))
        if target == END:
            self.transition(job, "done", "complete")
        else:
            successor = next(node for node in spec.nodes if node.id == target)
            for skipped in spec.nodes[i + 1 : spec.nodes.index(successor)]:
                self.event(
                    rid,
                    skipped.id,
                    "skip",
                    condition=skipped.when,
                    target=target,
                    message="Skipped because the condition was false: "
                    + skipped.when.replace("_", " "),
                )
            self.enqueue(rid, successor)
            following = self.one(
                "SELECT * FROM jobs WHERE run_id=? AND node=?", rid, successor.id
            )
            if self.session(rid)["step"]:
                self.transition(following, "paused", "pause")
            else:
                self.transition(following, "queued", "queued")

    async def execute(self, job):
        rid = job["run_id"]
        session = self.session(rid)
        spec = SystemSpec.model_validate_json(session["spec"])
        n = next(x for x in spec.nodes if x.id == job["node"])
        cfg = {"configurable": {"thread_id": rid}}
        graph = compile_graph(spec, self.saver)
        try:
            state = await graph.aget_state(cfg)
            # If a crash landed between checkpoint and event commits, adopt the
            # existing output. Never run the next step on the preceding lease.
            if state.values and n.id not in state.next:
                with self.db:
                    self.finish(job, spec, n, state)
                return
            if state.interrupts and session["decision"] is None:
                with self.db:
                    self.transition(
                        job, "waiting_approval", "approval", **state.interrupts[0].value
                    )
                return
            attempt = job["attempts"] + 1
            if attempt > n.attempts:
                with self.db:
                    self.transition(
                        job, "dlq", "error", message="Retry budget exhausted."
                    )
                return
            with self.db:
                self.db.execute(
                    "UPDATE jobs SET attempts=? WHERE id=?", (attempt, job["id"])
                )
                self.event(
                    rid,
                    n.id,
                    "start",
                    status="running",
                    attempt=attempt,
                    model=n.model,
                    version=n.prompt_ver,
                )
            data = None
            if session["decision"] is not None and state.interrupts:
                data = Command(resume=json.loads(session["decision"]))
            elif not state.values:
                data = {
                    "company": session["company"],
                    "payload": {"type": "RawEvent", "company": session["company"]},
                }
            async for item in graph.astream_events(data, cfg, version="v2"):
                if item["event"] == "on_custom_event" and item["name"] == "studio":
                    event = dict(item["data"])
                    with self.db:
                        self.event(rid, n.id, event.pop("type"), **event)
            state = await graph.aget_state(cfg)
            if self.session(rid)["status"] == "stopped":
                return
            with self.db:
                if state.interrupts:
                    self.db.execute(
                        "UPDATE jobs SET attempts=attempts-1 WHERE id=?", (job["id"],)
                    )
                    self.transition(
                        job, "waiting_approval", "approval", **state.interrupts[0].value
                    )
                else:
                    self.finish(job, spec, n, state)
        except Blocked as e:
            with self.db:
                self.transition(job, "stopped", "stop", message=str(e), suppressed=True)
        except CreditPause as e:
            with self.db:
                self.db.execute(
                    "UPDATE jobs SET attempts=attempts-1 WHERE id=?", (job["id"],)
                )
                self.transition(job, "credit_pause", "pause", message=str(e))
        except Exception as e:
            message = (
                str(e)
                if isinstance(e, Fault)
                else f"{type(e).__name__} in {n.id}. Check the node and its sources."
            )
            retry = (
                self.one("SELECT attempts FROM jobs WHERE id=?", job["id"])[0]
                < n.attempts
                and "attempt" in locals()
            )
            with self.db:
                self.transition(
                    job, "queued" if retry else "dlq", "error", message=message
                )
            if retry:
                await asyncio.sleep(0.35 * (2 ** (attempt - 1)))

    async def worker(self):
        while True:
            await self.wake.wait()
            job = self.one(
                "SELECT * FROM jobs WHERE status='queued' ORDER BY id LIMIT 1"
            )
            if not job:
                self.wake.clear()
                continue
            with self.db:
                self.db.execute(
                    "UPDATE jobs SET status='running' WHERE id=?", (job["id"],)
                )
                self.db.execute(
                    "UPDATE sessions SET status='running' WHERE id=?", (job["run_id"],)
                )
            task = asyncio.create_task(self.execute(job))
            self.active = (job["run_id"], task)
            try:
                await task
            except asyncio.CancelledError:
                if asyncio.current_task().cancelling():
                    raise
            finally:
                self.active = None

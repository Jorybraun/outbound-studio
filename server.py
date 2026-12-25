import asyncio
import contextlib
import json
import os
import re
from pathlib import Path
from contextlib import asynccontextmanager

os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"
os.environ["LANGCHAIN_TRACING"] = "false"
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse, Response
from fastapi.staticfiles import StaticFiles
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from pydantic import Field, ValidationError

import operations
from engine import Engine, TERMINAL
from spec import Strict, SystemSpec, Draft, MODELS, TOOLS, LOCKS, default_spec, generate

HERE = Path(__file__).resolve().parent
PORT = int(os.getenv("STUDIO_PORT", "4168"))


@asynccontextmanager
async def lifespan(app):
    os.umask(0o077)
    path = os.getenv("STUDIO_DB", str(HERE / "runtime.sqlite3"))
    async with AsyncSqliteSaver.from_conn_string(
        path + ".checkpoints.sqlite3"
    ) as saver:
        app.state.runtime = e = Engine(path, saver)
        worker = asyncio.create_task(e.worker())
        try:
            yield
        finally:
            worker.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await worker
            e.db.close()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def local(request: Request, call_next):
    headers = request.headers
    host = headers.get("host")
    if host not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}"):
        return JSONResponse({"detail": "Use the local Studio address."}, 403)
    if request.method != "GET" and (
        headers.get("x-studio") != "1"
        or headers.get("origin", "http://" + host) != "http://" + host
    ):
        return JSONResponse({"detail": "Local requests only."}, 403)
    response = await call_next(request)
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "Cross-Origin-Resource-Policy": "same-origin",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        }
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": exc.errors()[0]["msg"]}, 422)


@app.exception_handler(operations.Fault)
async def source_error(request, exc):
    return JSONResponse({"detail": str(exc)}, 422)


def engine():
    return app.state.runtime


@app.get("/favicon.ico")
async def favicon():
    return Response(status_code=204)


@app.get("/systems")
async def all_systems():
    e = engine()
    leads = await asyncio.to_thread(operations.accounts)
    return {
        "systems": [
            e.spec(s[0]).model_dump(include={"workspace_id", "name", "revision"})
            for s in e.db.execute("SELECT id FROM systems")
        ],
        "leads": [
            {
                "company": a["company"],
                "person": a["primary_contact"].get("person"),
                "bucket": a["queue_bucket"],
            }
            for a in leads
        ],
        "models": MODELS,
        "tools": TOOLS,
        "locked": LOCKS,
    }


class New(Strict):
    name: str = Field(min_length=1, max_length=70)


@app.post("/systems")
async def create(body: New):
    sid = re.sub("[^a-z0-9]+", "-", body.name.lower()).strip("-")[:45]
    if not sid:
        raise HTTPException(422, "Include a letter or a number.")
    return engine().save(default_spec(sid, body.name), True)


class Motion(Strict):
    workspace_id: str
    revision: int
    motion: str = Field(min_length=2, max_length=1200)
    model: str = "Pilot template"


@app.post("/systems/generate")
async def patch(body: Motion):
    e = engine()
    spec = e.spec(body.workspace_id)
    if spec.revision != body.revision:
        raise HTTPException(409, "Configuration changed. Reload first.")
    text = body.motion.strip()
    if body.model in MODELS[2:]:
        chunks = []
        async with asyncio.timeout(100):
            async for part, _ in operations.local_tokens(
                body.model,
                "Translate the motion into a short drafting instruction, with an optional question. Mention any extra approval step, hiring research or concise tone requested. No sending.",
                text,
            ):
                chunks.append(part)
        text = "".join(chunks)[:1200]
    try:
        return e.save(generate(spec, text))
    except ValidationError as exc:
        raise HTTPException(422, exc.errors()[0]["msg"])


@app.get("/systems/{sid}")
async def load(sid: str):
    return engine().spec(sid)


@app.put("/systems/{sid}")
async def update(sid: str, spec: SystemSpec):
    if sid != spec.workspace_id:
        raise HTTPException(409, "Workspace mismatch.")
    return engine().save(spec)


@app.get("/systems/{sid}/versions/{revision}")
async def version(sid: str, revision: int):
    row = engine().one(
        "SELECT spec FROM versions WHERE id=? AND revision=?", sid, revision
    )
    if not row:
        raise HTTPException(404, "Version not found.")
    return json.loads(row[0])


class Run(Strict):
    company: str = Field(min_length=1, max_length=180)
    idempotency_key: str = Field(min_length=1, max_length=96)
    step: bool = False
    revision: int | None = None


@app.post("/systems/{sid}/run")
async def start(sid: str, body: Run):
    if body.revision and body.revision != engine().spec(sid).revision:
        raise HTTPException(409, "Reload the latest configuration first.")
    return engine().start(sid, body)


@app.get("/systems/{sid}/runs")
async def history(sid: str):
    return [
        dict(r)
        for r in engine().db.execute(
            "SELECT id,company,ts,status FROM sessions WHERE system_id=? ORDER BY ts DESC",
            (sid,),
        )
    ]


@app.get("/runs/{rid}")
async def snapshot(rid: str):
    e = engine()
    s = e.session(rid)
    return {
        "id": rid,
        "status": s["status"],
        "company": s["company"],
        "spec": json.loads(s["spec"]),
        "events": e.events(rid),
        "jobs": [
            dict(j)
            for j in e.db.execute(
                "SELECT node,status,attempts,dlq_reason FROM jobs WHERE run_id=? ORDER BY id",
                (rid,),
            )
        ],
    }


class Decision(Strict):
    packet: Draft | None = None
    node: str | None = None
    seq: int | None = None


@app.post("/runs/{rid}/{action}")
async def control(rid: str, action: str, body: Decision):
    e = engine()
    decision = None
    if action == "approve":
        s = e.session(rid)
        if s["status"] != "waiting_approval":
            raise HTTPException(409, "Review is closed.")
        event = e.events(rid)[-1]
        if (body.seq is not None and body.seq != event["seq"]) or (
            body.node and event["node"] != body.node
        ):
            raise HTTPException(409, "This review has changed.")
        if event["node"] == "lint_and_review":
            if body.packet is None:
                raise HTTPException(422, "Review the draft first.")
            decision = body.packet.model_dump()
            errors = [
                h
                for h in await asyncio.to_thread(operations.lint, decision)
                if h["sev"] == "FAIL"
            ]
            if errors:
                raise HTTPException(
                    422,
                    "Fix "
                    + ", ".join(
                        f"{h['field']} line {h['line']} ({h['note']})" for h in errors
                    ),
                )
        else:
            if body.packet or body.seq != event["seq"]:
                raise HTTPException(409, "Confirm this evidence review.")
            decision = True
    return e.control(rid, action, decision)


@app.get("/systems/{sid}/stream")
async def stream(sid: str, run_id: str, request: Request, after: int = 0):
    e = engine()
    if e.session(run_id)["system_id"] != sid:
        raise HTTPException(404, "Run not found.")
    cursor = max(after, int(request.headers.get("last-event-id", "0")))

    async def events():
        nonlocal cursor
        idle = 0
        while not await request.is_disconnected():
            for event in e.events(run_id, cursor):
                cursor = event["seq"]
                yield f"id: {cursor}\ndata: {json.dumps(event)}\n\n"
            if e.session(run_id)["status"] in TERMINAL:
                if not e.events(run_id, cursor):
                    break
            idle += 1
            if idle % 120 == 0:
                yield ": heartbeat\n\n"
            await asyncio.sleep(0.07)

    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


if (HERE / "out").is_dir():
    app.mount("/", StaticFiles(directory=HERE / "out", html=True))

"""Local, allowlisted operations. There is deliberately no transport for messages."""

import asyncio
import importlib.util
import json
import os
import re
from pathlib import Path

import httpx
from jsonschema import Draft202012Validator
from langchain_core.callbacks.manager import adispatch_custom_event
from langgraph.types import interrupt
from spec import Draft, MODELS
from sources import source_root

HERE = Path(__file__).resolve().parent
ROOT = source_root()
DATA = ROOT / "handoff"
PILOT = "ab-founder-20-2026-12-25.json"
MODEL = HERE / ".local-model"
GENERIC = {
    "hello",
    "info",
    "contact",
    "team",
    "hi",
    "sales",
    "inquiries",
    "connect",
    "support",
    "careers",
    "jobs",
    "admin",
    "office",
    "hr",
    "recruiting",
}


class Blocked(Exception):
    pass


class CreditPause(Exception):
    pass


class Fault(Exception):
    pass


def read(file):
    try:
        return json.loads(file.read_text())
    except (ValueError, OSError):
        raise Fault(f"Cannot read {file.name}. Restore it and retry.")


def accounts():
    return read(DATA / "master-accounts.json")["accounts"]


def pilot(company):
    return next((p for p in read(DATA / PILOT) if p["company"] == company), None)


def lint(packet):
    path = DATA / "check_slop.py"
    module = importlib.util.spec_from_file_location("check_slop", path)
    checker = importlib.util.module_from_spec(module)
    module.loader.exec_module(checker)
    issues = []
    for field, value in packet.items():
        lines = [checker.Line(i, t) for i, t in enumerate(value.splitlines(), 1)]
        for h in checker.lint(lines):
            issues.append(
                {k: h[k] for k in ("line", "sev", "rule", "note")} | {"field": field}
            )
    return issues


def guard(company):
    """Return only minimal lead data to the graph, and re-read holds on every call."""
    a = next((v for v in accounts() if v["company"] == company), None)
    if not a:
        raise Blocked("Unknown account.")
    c = a["primary_contact"] or {}
    name = c.get("person") or ""
    email = (c.get("work_email") or "").strip().lower()
    try:
        content = (DATA / "suppression.md").read_text().casefold()
    except OSError:
        raise Blocked("Missing suppression list.")
    if not all(
        "## " + key in content
        for key in ("already sent", "active holds", "channel blockers", "generic inbox")
    ):
        raise Blocked("Suppression list is incomplete.")

    def key(v):
        return re.sub("[^a-z0-9]", "", v.casefold())

    holds = content.split("## active holds", 1)[1].split("\n## ", 1)[0].splitlines()[1:]
    if len([r for r in holds if r.strip().startswith("|")]) < 2 or any(
        r.strip() and not r.strip().startswith("|") for r in holds
    ):
        raise Blocked("Cannot verify active holds.")
    domain = (a.get("domain") or "").casefold().removeprefix("www.")
    for row in content.splitlines():
        if not row.strip().startswith("|"):
            continue
        if not row.strip().endswith("|") or row.count("|") < 3:
            raise Blocked("Malformed suppression row.")
        cols = row.strip().strip("|").split("|")
        aliases = {key(s.split("(")[0]) for s in cols[0].split("/")}
        if (
            key(company.split("(")[0]) in aliases
            or (domain and ("@" + domain in row or key(domain) in aliases))
            or (email and email in row)
            or (len(name.split()) > 1 and name.casefold() in row)
        ):
            raise Blocked("Account or contact on suppression list.")
    statefile = ROOT / "operator-state.json"
    status = read(statefile) if statefile.exists() else {}
    if status.get("account_notes", {}).get(company, {}).get(
        "hold_override"
    ) == "hold" or status.get("pilot_reviews", {}).get(company, {}).get("status") in (
        "hold",
        "needs_fix",
    ):
        raise Blocked("Account held in Systems Lab.")
    if a["queue_bucket"] not in ("ready_email_and_li", "linkedin_only") or a[
        "outreach_status"
    ] not in ("never_sent", "drafted"):
        raise Blocked("Previously contacted, held or missing account review.")
    if not name or (email and email.partition("@")[0].split("+")[0] in GENERIC):
        raise Blocked("No named owner or shared inbox.")
    verified = (
        a["queue_bucket"] != "linkedin_only"
        and c.get("email_status") == "verified"
        and re.fullmatch(r"[a-z0-9_.+-]+@[a-z0-9.-]+\.[a-z]{2,}", email)
    )
    if not verified and not c.get("linkedin_url"):
        raise Blocked("Missing verified channel.")
    return a, email if verified else ""


def channels(a, address):
    return {
        "email": address,
        "linkedin": a["primary_contact"].get("linkedin_url") or "",
        "queue": a["queue_bucket"],
    }


def evidence(company):
    a, _ = guard(company)
    return {
        "company": company,
        "hiring": a["hiring_status"],
        "fit": a["fit_note"],
        "source": a["source_url"],
    }


def board(company):
    return [
        {k: r.get(k) for k in ("title", "location", "url")}
        for r in read(ROOT / "data.json")["roles"]
        if r["company"] == company
    ][:10]


def load_copy(company, owner):
    saved = pilot(company)
    if not saved:
        return {}
    if saved["person"] != owner:
        raise Blocked("Saved draft is for a different contact.")
    return {
        "subject": saved["subject"],
        "email": saved["email_body"],
        "dm": saved["linkedin_dm"],
    }


def render(template, variables):
    return re.sub(r"\{\{(\w+)\}\}", lambda m: str(variables.get(m[1], m[0])), template)


def compose(prompt, model, company, person, saved):
    first = person.split()[0]
    short = f"Hi {first}, are you the right person to ask about hiring at {company}?"
    values = {"subject": f"Hiring at {company}", "email": short, "dm": short}
    if model != "Short template":
        values.update(saved)
    segments = re.split(r"(?im)^# (Subject|Email|LinkedIn)\s*\n", prompt)
    fields = dict(zip(segments[1::2], segments[2::2]))
    if not fields:
        fields["Email"] = prompt
    return Draft(
        **{
            k: render(
                fields.get(label, values[k]).strip(),
                values | {"company": company, "first": first},
            )
            for k, label in zip(values, ("Subject", "Email", "LinkedIn"))
        }
    ).model_dump()


async def emit(kind, **data):
    await adispatch_custom_event("studio", {"type": kind, **data})


async def call(tool, args, fn):
    await emit("tool_start", tool=tool, args=args)
    await asyncio.sleep(0.38)  # Keep short local calls legible in live mode.
    try:
        result = await asyncio.to_thread(fn)
    except Exception as exc:
        await emit(
            "tool_error",
            tool=tool,
            message=str(exc)
            if isinstance(exc, (Blocked, Fault))
            else "Local tool failed",
        )
        raise
    await emit("tool_end", tool=tool, result=result)
    return result


async def local_tokens(model, instructions, prompt):
    if model == "Apple Intelligence":
        if not MODEL.exists():
            raise Fault("Build the Apple Intelligence adapter first.")
        proc = await asyncio.create_subprocess_exec(
            str(MODEL), stdin=-1, stdout=-1, stderr=asyncio.subprocess.DEVNULL
        )
        try:
            proc.stdin.write(
                json.dumps(dict(instructions=instructions, prompt=prompt)).encode()
            )
            proc.stdin.close()
            async for line in proc.stdout:
                if line.strip() == b"unavailable":
                    raise Fault("Apple Intelligence unavailable on this Mac.")
                yield json.loads(line), 0
            if await proc.wait():
                raise Fault("Apple Intelligence could not complete this prompt.")
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
    elif model in MODELS[3:]:
        try:
            async with httpx.AsyncClient(trust_env=False, timeout=60) as client:
                async with client.stream(
                    "POST",
                    "http://127.0.0.1:11434/api/generate",
                    json={
                        "model": model.split(" · ")[1],
                        "system": instructions,
                        "prompt": prompt,
                        "stream": True,
                        "options": {"num_predict": 800},
                    },
                ) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        part = json.loads(line)
                        yield (
                            part.get("response", ""),
                            part.get("eval_count", 0)
                            + part.get("prompt_eval_count", 0),
                        )
        except httpx.HTTPError:
            raise Fault(
                "Local Ollama model unavailable. Start it or choose a template."
            )


async def infer(n, payload):
    await emit(
        "tool_start", tool=n.model, args={"instructions": n.prompt, "context": payload}
    )
    answer = ""
    async with asyncio.timeout(100):
        async for chunk, count in local_tokens(
            n.model, n.prompt, json.dumps(payload, ensure_ascii=False)
        ):
            answer += chunk
            await emit("token", chunk=chunk, tokens=count)
    if not answer.strip():
        raise Fault("Empty local model response.")
    await emit("tool_end", tool=n.model, result=answer)
    return answer


def validate(schema, value, label):
    if not Draft202012Validator(schema).is_valid(value):
        raise Fault(f"{label} does not match this node's schema.")


def identity(a):
    c = a["primary_contact"]
    return {"person": c["person"], "title": c.get("title"), "company": a["company"]}


async def operate(n, state):
    company = state["company"]
    prev = state["payload"]
    validate(n.input_schema, prev, "Input")
    agent = n.kind == "agent" and n.model in MODELS[2:]
    if n.op == "signal":

        def gate():
            a, _ = guard(company)
            return {
                "company": company,
                "status": a["outreach_status"],
                "linkedin_only": a["queue_bucket"] == "linkedin_only",
                "suppression": "clear in local files",
            }

        out = {
            "type": "GateResult",
            **await call("suppression", {"company": company}, gate),
        }
    elif n.op == "enrich":
        owner = await call(
            "master_accounts", {"company": company}, lambda: identity(guard(company)[0])
        )
        if "role_board" in n.tools:
            owner["roles"] = await call(
                "role_board", {"company": company}, lambda: board(company)
            )
        out = {
            "type": "OwnerCandidate",
            "linkedin_only": prev["linkedin_only"],
            **owner,
        }
    elif n.op in ("research", "note"):
        out = {**prev, "type": "TeamEvidence"}
        if "firecrawl" in n.tools:
            credits = int(os.getenv("FIRECRAWL_CREDITS", "0"))
            await emit("credit_check", tool="firecrawl", credits=credits)
            if credits < 100:
                raise CreditPause(
                    "Firecrawl needs at least 100 credits. Check the local credit balance."
                )
            raise Fault(
                "External research is disabled in local mode. Remove Firecrawl and run again."
            )
        tasks = {}
        if "team_evidence" in n.tools:
            tasks["evidence"] = call(
                "team_evidence", {"company": company}, lambda: evidence(company)
            )
        if "role_board" in n.tools:
            tasks["roles"] = call(
                "role_board", {"company": company}, lambda: board(company)
            )
        results = await asyncio.gather(*tasks.values(), return_exceptions=True)
        for key, value in zip(tasks, results):
            if isinstance(value, BaseException):
                raise value
            out[key] = value
        if n.kind == "human_gate":
            if interrupt({"evidence": prev, "instruction": n.prompt}) is not True:
                raise Blocked("Evidence declined.")
            out[n.id] = "Reviewed"
    elif n.op == "draft":
        a, address = await asyncio.to_thread(guard, company)
        if identity(a)["person"] != prev["person"]:
            raise Blocked("The account owner changed.")
        saved = {}
        if "pilot_copy" in n.tools:
            saved = await call(
                "pilot_copy",
                {"company": company},
                lambda: load_copy(company, prev["person"]),
            )
        packet = await call(
            "compose",
            {"company": company, "renderer": n.model, "prompt_ver": n.prompt_ver},
            lambda: compose(n.prompt, n.model, company, prev["person"], saved),
        )
        if agent:
            answer = await infer(
                n,
                {
                    "evidence": prev,
                    "template": packet,
                    "task": "Return only JSON with subject, email and dm strings.",
                },
            )
            packet = Draft.model_validate_json(answer).model_dump()
        else:
            for piece in re.findall(r".{1,36}|\n", packet["email"]):
                await emit("text", chunk=piece)
                await asyncio.sleep(0.032)
        out = {
            "type": "DraftPacket",
            "packet": packet,
            "owner": identity(a),
            "channels": channels(a, address),
        }
    elif n.op == "review":
        issues = await call("check_slop", prev["packet"], lambda: lint(prev["packet"]))
        approved = Draft.model_validate(
            interrupt(
                {
                    "packet": prev["packet"],
                    "issues": issues,
                    "owner": prev["owner"],
                    "channels": prev["channels"],
                }
            )
        ).model_dump()
        issues = await call("check_slop", approved, lambda: lint(approved))
        if any(h["sev"] == "FAIL" for h in issues):
            raise Blocked("Edited copy failed lint.")
        out = {
            "type": "ReviewDecision",
            "approved": True,
            "packet": approved,
            "owner": prev["owner"],
            "channels": prev["channels"],
        }
    else:
        if prev.get("type") != "ReviewDecision" or prev.get("approved") is not True:
            raise Blocked("Missing approval.")

        def release():
            a, address = guard(company)
            if identity(a) != prev["owner"] or channels(a, address) != prev["channels"]:
                raise Blocked("Contact changed since review.")
            return {
                "draft": prev["packet"],
                "recipient": address,
                "linkedin": bool(a["primary_contact"].get("linkedin_url")),
                "sent": False,
            }

        out = {
            "type": "OutcomeEvent",
            **await call("draft_card", {"company": company, "approved": True}, release),
        }
    if n.op in ("research", "enrich", "note") and n.kind != "human_gate":
        out[n.id] = (
            await infer(n, out)
            if agent
            else render(n.prompt, dict(out, company=company))
        )
    validate(n.output_schema, out, "Output")
    return {"payload": out}

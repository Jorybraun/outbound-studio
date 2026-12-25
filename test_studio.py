"""Run the local graph, worker, checkpointer, and HTTP API against fictional accounts."""

import time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

import operations
from fixtures import make_fixture
from server import app


def session():
    return TestClient(app, base_url="http://127.0.0.1:4168", headers={"x-studio": "1"})


@pytest.fixture
def source(tmp_path, monkeypatch):
    root = tmp_path / "synthetic"
    make_fixture(root)
    monkeypatch.setattr(operations, "ROOT", root)
    monkeypatch.setattr(operations, "DATA", root / "handoff")
    monkeypatch.setenv("STUDIO_DB", str(tmp_path / "runtime.sqlite3"))
    return root


@pytest.fixture
def client(source):
    with session() as api:
        yield api


def start(client, *, company="Northwind", step=False, key=None):
    body = {"company": company, "step": step, "idempotency_key": key or uuid4().hex}
    response = client.post("/systems/pipey/run", json=body)
    response.raise_for_status()
    return response.json()["id"]


def read_run(client, run):
    response = client.get(f"/runs/{run}")
    response.raise_for_status()
    return response.json()


def wait_for(client, run, status):
    deadline = time.monotonic() + 15
    while True:
        result = read_run(client, run)
        if result["status"] == status:
            return result
        if time.monotonic() >= deadline or result["status"] in (
            "done",
            "stopped",
            "dlq",
        ):
            trace = [(e["type"], e.get("node")) for e in result["events"]]
            pytest.fail(f"Expected {status}, got {result['status']}. Events {trace}")
        time.sleep(0.05)


def patches(result):
    return [e["patch"] for e in result["events"] if e["type"] == "state"]


def command(client, run, action, packet=None):
    body = {} if packet is None else {"packet": packet}
    return client.post(f"/runs/{run}/{action}", json=body)


def test_edited_approval_releases_only_the_reviewed_draft_and_replays_after_restart(
    source,
):
    with session() as client:
        key = uuid4().hex
        run = start(client, key=key)
        assert start(client, key=key) == run
        waiting = wait_for(client, run, "waiting_approval")
        assert [p["type"] for p in patches(waiting)] == [
            "GateResult",
            "OwnerCandidate",
            "TeamEvidence",
            "DraftPacket",
        ]
        packet = patches(waiting)[-1]["packet"]
        assert packet["subject"] == "Northwind deployment role"
        assert not any(e.get("tool") == "draft_card" for e in waiting["events"])
        calls = {e["tool"] for e in waiting["events"] if e["type"] == "tool_end"}
        assert {
            "suppression",
            "master_accounts",
            "role_board",
            "pilot_copy",
            "compose",
            "check_slop",
        } <= calls
        bad = dict(packet, email="I hope this email finds you well.")
        assert 400 <= command(client, run, "approve", bad).status_code < 500
        assert read_run(client, run)["status"] == "waiting_approval"

    with session() as client:
        assert read_run(client, run)["status"] == "waiting_approval"
        edited = dict(
            packet, email="Hi Ada, are you still hiring a deployment engineer?"
        )
        command(client, run, "approve", edited).raise_for_status()
        done = wait_for(client, run, "done")
        review, outcome = patches(done)[-2:]
        assert review["type"] == "ReviewDecision" and review["approved"] is True
        assert review["packet"] == edited
        assert outcome["type"] == "OutcomeEvent" and outcome["sent"] is False
        assert (
            outcome["draft"] == edited
            and outcome["recipient"] == "ada@northwind.example"
        )
        assert 400 <= command(client, run, "approve", edited).status_code < 500

    with session() as client:
        replay = read_run(client, run)
        assert replay["events"] == done["events"]
        assert replay["spec"] == done["spec"]


def test_new_suppression_during_review_blocks_release(client, source):
    run = start(client)
    packet = patches(wait_for(client, run, "waiting_approval"))[-1]["packet"]
    with (source / "handoff" / "suppression.md").open("a") as holds:
        holds.write("| Northwind | Hold |\n")
    response = command(client, run, "approve", packet)
    if response.is_success:
        result = wait_for(client, run, "stopped")
    else:
        assert 400 <= response.status_code < 500
        result = read_run(client, run)
        assert result["status"] in ("stopped", "waiting_approval")
    assert not any(p["type"] == "OutcomeEvent" for p in patches(result))


def test_held_account_cannot_reach_enrichment(client):
    run = start(client, company="Held Labs")
    result = wait_for(client, run, "stopped")
    assert not patches(result)
    assert not any(e.get("tool") == "master_accounts" for e in result["events"])


def test_invalid_changes_do_not_weaken_gates_or_replace_the_saved_spec(client):
    original = client.get("/systems/pipey").json()
    for index, invalid in [
        (0, {"tools": []}),
        (2, {"attempts": 4}),
        (2, {"input_schema": {"$ref": "https://northwind.example/schema"}}),
        (4, {"kind": "function"}),
        (5, {"tools": ["draft_card", "send_email"]}),
    ]:
        spec = client.get("/systems/pipey").json()
        spec["nodes"][index].update(invalid)
        assert 400 <= client.put("/systems/pipey", json=spec).status_code < 500
    assert client.get("/systems/pipey").json() == original


def test_one_step_advances_one_node_and_stop_is_terminal(client):
    run = start(client, step=True)
    assert [p["type"] for p in patches(wait_for(client, run, "paused"))] == [
        "GateResult"
    ]
    assert 400 <= command(client, run, "approve").status_code < 500
    command(client, run, "step").raise_for_status()
    assert [p["type"] for p in patches(wait_for(client, run, "paused"))] == [
        "GateResult",
        "OwnerCandidate",
    ]
    command(client, run, "stop").raise_for_status()
    result = wait_for(client, run, "stopped")
    assert 400 <= command(client, run, "resume").status_code < 500
    assert len(patches(result)) == 2


def test_model_prompt_and_tool_edits_are_pinned_to_the_run(client):
    spec = client.get("/systems/pipey").json()
    draft = spec["nodes"][3]
    version = draft["prompt_ver"]
    draft.update(
        model="Short template",
        prompt="Hi {{first}}, who handles hiring at {{company}}?",
        tools=["compose"],
    )
    client.put("/systems/pipey", json=spec).raise_for_status()
    run = start(client)
    result = wait_for(client, run, "waiting_approval")
    assert result["spec"]["nodes"][3]["prompt_ver"] == version + 1
    assert (
        patches(result)[-1]["packet"]["email"]
        == "Hi Ada, who handles hiring at Northwind?"
    )
    assert not any(e.get("tool") == "pilot_copy" for e in result["events"])
    command(client, run, "stop").raise_for_status()
    wait_for(client, run, "stopped")


def test_research_retries_are_bounded_and_failure_is_replayable(client, monkeypatch):
    calls = []

    def unavailable(company):
        calls.append(company)
        raise operations.Fault("Synthetic board unavailable")

    monkeypatch.setattr(operations, "board", unavailable)
    spec = client.get("/systems/pipey").json()
    spec["nodes"][2]["attempts"] = 3
    client.put("/systems/pipey", json=spec).raise_for_status()
    run = start(client)
    result = wait_for(client, run, "dlq")
    assert calls == ["Northwind"] * 3
    assert any(e["type"] == "tool_error" for e in result["events"])
    assert [p["type"] for p in patches(result)] == ["GateResult", "OwnerCandidate"]
    assert read_run(client, run)["events"] == result["events"]


def test_low_credits_pause_research_before_drafting(client, monkeypatch):
    monkeypatch.setenv("FIRECRAWL_CREDITS", "99")
    spec = client.get("/systems/pipey").json()
    spec["nodes"][2]["tools"].append("firecrawl")
    client.put("/systems/pipey", json=spec).raise_for_status()
    run = start(client)
    result = wait_for(client, run, "credit_pause")
    assert any(
        e["type"] == "credit_check" and e["credits"] == 99 for e in result["events"]
    )
    assert [p["type"] for p in patches(result)] == ["GateResult", "OwnerCandidate"]
    command(client, run, "stop").raise_for_status()
    wait_for(client, run, "stopped")

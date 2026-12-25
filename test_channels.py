"""Additional local acceptance tests for changed routes and dynamic steps."""

import json

from test_studio import start, wait_for, command, patches, source, client


def change_contact(root, channel_only=False):
    path = root / "handoff" / "master-accounts.json"
    data = json.loads(path.read_text())
    item = data["accounts"][0]
    if channel_only:
        item["queue_bucket"] = "linkedin_only"
        item["primary_contact"]["linkedin_url"] = (
            "https://www.linkedin.com/in/fictional-example"
        )
    else:
        item["primary_contact"]["work_email"] = "different@northwind.example"
    path.write_text(json.dumps(data))


def test_changed_destination_after_review_prevents_handoff(client, source):
    run = start(client)
    waiting = wait_for(client, run, "waiting_approval")
    change_contact(source)
    command(client, run, "approve", patches(waiting)[-1]["packet"]).raise_for_status()
    stopped = wait_for(client, run, "stopped")
    assert "changed" in stopped["events"][-1]["message"]
    assert all(p["type"] != "OutcomeEvent" for p in patches(stopped))


def test_linkedin_only_never_exposes_an_email_action(client, source):
    change_contact(source, True)
    run = start(client)
    waiting = wait_for(client, run, "waiting_approval")
    assert not waiting["events"][-1]["channels"]["email"]
    command(client, run, "approve", patches(waiting)[-1]["packet"]).raise_for_status()
    outcome = patches(wait_for(client, run, "done"))[-1]
    assert not outcome["recipient"] and outcome["linkedin"] and not outcome["sent"]


def test_generated_gate_does_not_replace_final_approval(client):
    spec = client.post(
        "/systems/generate",
        json={
            "workspace_id": "pipey",
            "revision": 1,
            "motion": "Include an extra approval step and a concise email.",
        },
    ).json()
    assert len(spec["nodes"]) == 7
    run = start(client)
    gate = wait_for(client, run, "waiting_approval")["events"][-1]
    assert gate["node"].startswith("custom_")
    assert command(client, run, "approve").status_code == 409
    client.post(
        "/runs/" + run + "/approve", json={"seq": gate["seq"]}
    ).raise_for_status()
    final = wait_for(client, run, "waiting_approval")["events"][-1]
    assert final["node"] == "lint_and_review" and final["seq"] != gate["seq"]
    command(client, run, "stop").raise_for_status()
    wait_for(client, run, "stopped")


def test_rejects_invalid_holds_and_untrusted_requests(client, source):
    assert (
        client.post(
            "/systems",
            headers={"origin": "https://other.example"},
            json={"name": "other"},
        ).status_code
        == 403
    )
    assert client.get("/systems", headers={"host": "other.example"}).status_code == 403
    path = source / "handoff" / "suppression.md"
    path.write_text(
        path.read_text().replace("| Held Labs | Do not contact |", "Northwind - HOLD")
    )
    result = wait_for(client, start(client), "stopped")
    assert not patches(result)


def test_conditional_review_branches_on_persisted_role_evidence(client, source):
    spec = client.post(
        "/systems/generate",
        json={
            "workspace_id": "pipey",
            "revision": 1,
            "motion": "Add an extra review if no roles were found.",
        },
    ).json()
    assert spec["nodes"][3]["when"] == "missing_roles"
    run = start(client)
    with_roles = wait_for(client, run, "waiting_approval")
    assert with_roles["events"][-1]["node"] == "lint_and_review"
    assert any(
        e["type"] == "skip" and e["target"] == "draft_copy"
        for e in with_roles["events"]
    )
    command(client, run, "stop")
    (source / "data.json").write_text('{"roles":[]}')
    second = start(client)
    without = wait_for(client, second, "waiting_approval")
    assert without["events"][-1]["node"] == spec["nodes"][3]["id"]
    assert not any(p["type"] == "DraftPacket" for p in patches(without))
    command(client, second, "stop")

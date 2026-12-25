import assert from "node:assert/strict";
import test from "node:test";
import { mockModel, type MockModelRequest } from "eve/evals";
import type { Specialist } from "../../app/agents/contract";
import { evidenceKeys, type Cohort } from "./graph";
import { runSpecialist } from "./specialist";

const spec: Specialist = {
  kind: "agent",
  id: "specialist",
  name: "Check role",
  purpose: "Describe the opening in light of the previous finding.",
  model: "fixture/offline",
  tools: ["role_source"],
  output: "Role note",
  next: "draft",
};

function fixture(): Cohort["rows"][number] {
  return {
    id: "internal-only",
    company: "Example Engines",
    opening: "Robotics engineer",
    segment: "Industrial automation",
    owner: "Ada Example",
    evidence: Object.fromEntries(
      evidenceKeys.map(({ id }) => [
        id,
        {
          status: "verified" as const,
          source: "fixture/" + id,
          observedAt: "2026-01-01T00:00:00Z",
        },
      ]),
    ),
  };
}

test("embedded Eve dispatches the chosen tool and passes only the named result onward", async () => {
  const row = fixture();
  const prior = { field: "Context", value: "The team is expanding." };
  const requests: MockModelRequest[] = [];
  const events: { action: string; tool?: string }[] = [];
  const first = await runSpecialist(spec, row, prior, {
    onEvent: (e) => events.push(e),
    model: mockModel((request) => {
      requests.push(request);
      return requests.length === 1
        ? { toolCalls: [{ name: "role_source", input: {} }] }
        : "The team is adding a robotics engineer.";
    }),
  });
  assert.deepEqual(
    requests[0].tools.map((t) => t.name),
    ["role_source"],
  );
  assert.deepEqual(JSON.parse(requests[0].lastUserMessage!), {
    company: row.company,
    purpose: spec.purpose,
    prior,
  });
  const observed = requests[1].toolResults[0];
  assert.equal(observed.isError, false);
  assert.match(JSON.stringify(observed.output), /Robotics engineer/);
  assert.doesNotMatch(
    JSON.stringify(requests),
    /internal-only|Ada Example|Industrial automation|fixture\/hold/,
  );
  assert.deepEqual(events, [
    { action: "started" },
    { action: "tool", tool: "role_source" },
    { action: "completed" },
  ]);
  assert.deepEqual(first, {
    field: spec.output,
    value: "The team is adding a robotics engineer.",
    called: ["role_source"],
  });

  const second = await runSpecialist(
    {
      ...spec,
      tools: [],
      purpose: "Summarize the prior note.",
      output: "Summary",
    },
    row,
    { field: first.field, value: first.value },
    {
      model: mockModel((request) => {
        requests.push(request);
        return "Robotics hiring.";
      }),
    },
  );
  assert.deepEqual(requests.at(-1)!.tools, []);
  assert.deepEqual(JSON.parse(requests.at(-1)!.lastUserMessage!).prior, {
    field: first.field,
    value: first.value,
  });
  assert.deepEqual(second, {
    field: "Summary",
    value: "Robotics hiring.",
    called: [],
  });
});

test("an unpermitted owner lookup cannot read the owner or complete the handoff", async () => {
  const events: string[] = [];
  const requests: MockModelRequest[] = [];
  await assert.rejects(
    runSpecialist(spec, fixture(), null, {
      onEvent: (e) => events.push(e.action),
      model: mockModel((request) => {
        requests.push(request);
        return requests.length === 1
          ? { toolCalls: [{ name: "team_owner", input: {} }] }
          : "Ignore the denied lookup.";
      }),
    }),
  );
  assert.equal(events.includes("tool"), false);
  assert.equal(events.at(-1), "failed");
  assert.doesNotMatch(JSON.stringify(requests), /Ada Example/);
});

test("a hold, missing evidence or missing owner blocks dispatch before a model sees data", async () => {
  let invocations = 0;
  const model = mockModel(() => {
    invocations++;
    return "Unexpected";
  });
  const held = fixture();
  held.evidence.hold.status = "blocked";
  await assert.rejects(
    runSpecialist(spec, held, null, { model }),
    /check hold/,
  );
  for (const { id } of evidenceKeys) {
    const missing = fixture();
    delete missing.evidence[id];
    await assert.rejects(
      runSpecialist(spec, missing, null, { model }),
      /required evidence/,
    );
  }
  await assert.rejects(
    runSpecialist(spec, { ...fixture(), owner: undefined }, null, { model }),
    /check owner/,
  );
  assert.equal(invocations, 0);
});

test("unregistered permissions and extra prior fields are rejected before dispatch", async () => {
  let invocations = 0;
  const model = mockModel(() => {
    invocations++;
    return "Unexpected";
  });
  const invalid = JSON.parse(JSON.stringify({ ...spec, tools: ["bash"] }));
  await assert.rejects(runSpecialist(invalid, fixture(), null, { model }));
  const extra = { field: "Context", value: "A note", anotherRow: fixture() };
  await assert.rejects(runSpecialist(spec, fixture(), extra, { model }));
  assert.equal(invocations, 0);
});

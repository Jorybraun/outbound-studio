import assert from "node:assert/strict";
import test from "node:test";
import { chain, start, toGraph } from "../../app/agents/chain";
import { activitySchema } from "../../app/agents/activity";
import { Book } from "./book";
import { demoAuthor, demoSpecialist } from "./demo";
import { digest, examples, type Graph } from "./graph";
import { cycleMission, missionSchema, sameWorkflow, status } from "./mission";
import { scriptedEditor, tryMission } from "./mission-example";
import { drillConfig } from "./mission-drill";
import { dispatchOne, packets } from "./queue";

function setup() {
  const original = chain(start());
  const workflow = toGraph(
    "Custom hiring research",
    [
      {
        ...original.agents[0],
        id: "custom_remit",
        name: "Confirm remit",
        output: "Scope check",
        purpose: "Identify what the team ships to customers.",
        model: "example/paid",
      },
      ...original.agents,
    ],
    original.note,
  );
  const config = missionSchema.parse({
    ...drillConfig,
    workflow,
    specialistSessions: { daily: 4, total: 4 },
    maxPlanningSessions: 2,
  });
  const feed = examples();
  const now = new Date(feed.asOf);
  const context = {
    config,
    clock: () => now,
    inputs: digest([feed, []]),
    current: () => true,
  };
  return {
    config,
    workflow,
    context,
    now,
    input: { feed, observations: [], now },
  };
}

test("a fixed workflow refuses a missing grant, hidden gate change, mixed providers or incomplete route allowance", () => {
  const { config, workflow } = setup();
  const allowed = (fields: object) =>
    missionSchema.safeParse({ ...config, ...fields }).success;
  assert.ok(allowed({ model: "example/paid" }));
  assert.ok(!allowed({ model: "other/provider" }));
  assert.ok(!allowed({ tools: ["role_source"] }));
  assert.ok(!allowed({ specialistSessions: { daily: 3, total: 4 } }));
  const mixed = structuredClone(workflow);
  Object.assign(mixed.nodes[2], { model: "other/provider" });
  assert.ok(!allowed({ workflow: mixed }));
  const bypass = structuredClone(workflow);
  Object.assign(bypass.nodes[0], { fail: "note" });
  assert.ok(!allowed({ workflow: bypass }));
  for (const patch of [
    { tools: ["company_profile"] },
    { model: "example/other" },
    { output: "New" },
    { purpose: "Different" },
    { next: "note" },
  ]) {
    const changed = structuredClone(workflow);
    Object.assign(changed.nodes[1], patch);
    assert.equal(sameWorkflow(workflow, changed), false);
  }
});

test("a proposed graph replacement fails, then the unchanged four agents run after a valid draft comparison", async () => {
  const { config, workflow, input, context, now } = setup();
  const b = new Book(config.workspace, null);
  try {
    const fail = await cycleMission(b, config, {
      ...input,
      model: demoAuthor(),
    });
    assert.equal(fail.phase, "planning failed");
    assert.equal(b.assigned().size, 0);
    assert.equal(
      (await cycleMission(b, config, { ...input, model: scriptedEditor() }))
        .phase,
      "retry scheduled",
    );
    now.setUTCHours(now.getUTCHours() + 1);
    assert.equal(
      (await cycleMission(b, config, { ...input, model: scriptedEditor() }))
        .phase,
      "observing",
    );
    const state = status(b, now)!;
    assert.equal(state.trials.length, 1);
    const id = state.trials[0].id;
    const plan = b.get(id);
    assert.deepEqual(plan.baseline, workflow);
    assert.ok(sameWorkflow(workflow, plan.candidate));
    assert.notDeepEqual(
      chain(plan.baseline).note.body,
      chain(plan.candidate).note.body,
    );
    const stale = structuredClone(config);
    Object.assign(stale.workflow!.nodes[1], { purpose: "Change the purpose." });
    await assert.rejects(
      cycleMission(b, stale, input),
      /Configuration differs/,
    );
    const run = (ctx = context) =>
      dispatchOne(b, ctx, { scope: id, model: demoSpecialist() });
    assert.equal(
      (await run({ ...context, config: stale })).state,
      "unavailable",
    );
    const denied = await dispatchOne(b, context, {
      scope: id,
      model: "example/paid",
    });
    assert.equal(denied.state, "disabled");
    assert.equal((await run()).state, "completed");
    const index = packets(b, context);
    assert.ok("ready" in index && index.ready?.length === 1);
    const reviewed = packets(b, context, index.ready[0].companyId);
    assert.ok(
      reviewed.state === "manual review" &&
        "notes" in reviewed &&
        reviewed.notes,
    );
    assert.deepEqual(
      reviewed.notes.map((n) => n.field),
      chain(workflow).agents.map((n) => n.output),
    );
    assert.deepEqual(reviewed.notes[0].called, ["role_source"]);
    assert.match(reviewed.notes[1].value, /Received Scope check/);
    assert.equal((await run()).state, "mission limit");
    assert.equal(b.research.progress(id).size, 1);
  } finally {
    b.close();
  }
});

test("an exported canvas rehearsal keeps agent names and prompts local and never invents sales results", async () => {
  const { config, workflow } = setup();
  const r = await tryMission(config);
  assert.equal(r.mode, "rehearsal");
  assert.equal(r.rehearsal?.revision, digest(workflow));
  assert.deepEqual(
    r.rehearsal?.calls.map((t) => [...t].sort()),
    chain(workflow).agents.map((a) => [...a.tools].sort()),
  );
  assert.equal(r.rounds[0].research?.sessions, 4);
  assert.equal(r.rounds[0].research?.available, 1);
  assert.equal(r.rounds[0].A.contacted + r.rounds[0].B.contacted, 0);
  assert.doesNotMatch(
    JSON.stringify(r),
    /Confirm remit|custom_remit|Scope check|customers|Example owner|example\/paid/,
  );
  const bogus = structuredClone(r);
  bogus.rounds[0].A.contacted++;
  assert.equal(activitySchema.safeParse(bogus).success, false);
  const inconsistent = structuredClone(r);
  inconsistent.work.find((e) => e.action === "research completed")!.count = 500;
  assert.equal(activitySchema.safeParse(inconsistent).success, false);
  const incorrect = structuredClone(r);
  incorrect.work.find((e) => e.action === "experiment")!.count = 2;
  assert.equal(activitySchema.safeParse(incorrect).success, false);
  const missing = structuredClone(r);
  missing.rehearsal!.calls.pop();
  assert.equal(activitySchema.safeParse(missing).success, false);
  await assert.rejects(
    tryMission({ ...config, model: "example/paid" }),
    /offline canvas mission/,
  );
  await assert.rejects(
    tryMission({ ...config, workflow: undefined }),
    /offline canvas mission/,
  );
});

test("zero-tool steps still produce one named handoff on the offline mission", async () => {
  const { config, workflow } = setup();
  const first = chain(workflow);
  const step = { ...first.agents[0], tools: [] };
  const noTools: Graph = toGraph("One specialist", [step], first.note);
  const r = await tryMission({
    ...config,
    workflow: noTools,
    tools: [],
    specialistSessions: { daily: 1, total: 1 },
  });
  assert.deepEqual(r.rehearsal?.calls, [[]]);
  assert.equal(r.rounds[0].research?.sessions, 1);
});

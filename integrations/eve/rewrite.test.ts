import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mockModel } from "eve/evals";
import { activitySchema } from "../../app/agents/activity";
import { chain, start } from "../../app/agents/chain";
import { Book } from "./book";
import { demoAuthor } from "./demo";
import { boardFixture, saveExample } from "./discovery-drill";
import { compile, digest } from "./graph";
import { missionSchema, pauseMission, status } from "./mission";
import { report } from "./mission-report";
import type { Model } from "./operator";
import { recoveryModel } from "./recovery-drill";
import { targets } from "./recovery-store";
import {
  exampleEdit,
  rewriteConfig,
  rewriteDrill,
  rewriteModel,
} from "./rewrite-drill";
import { inspectEdit } from "./rewrite-probe";
import { editSchema, verifyCitation, revisedGraph } from "./rewrite-program";
import { readPackets, runFiles, supervise } from "./supervise";

function fixture(discovery = false) {
  const { config, feed, now } = rewriteConfig();
  const dir = mkdtempSync(join(tmpdir(), "studio-proof-"));
  const file = join(dir, "mission.json");
  const boards = boardFixture(160);
  const save = () => {
    if (discovery) {
      Object.assign(boards.config, config);
      saveExample(dir, boards);
    } else {
      writeFileSync(file, JSON.stringify(config));
      writeFileSync(join(dir, "signals.json"), JSON.stringify(feed));
    }
    writeFileSync(join(dir, "observations.json"), "[]");
  };
  save();
  function open() {
    return new Book(config.workspace, dir);
  }
  const read = <T>(f: (b: Book) => T) => {
    const b = open();
    try {
      return f(b);
    } finally {
      b.close();
    }
  };
  const view = () => read((b) => report(b));
  const packet = (id?: string) => read((b) => readPackets(b, file, id, now));
  const run = async (
    model: Model = rewriteModel(),
    grant = { rewrite: true, repair: true, scope: "mission" },
  ) => {
    const b = open();
    try {
      const result = await runFiles(b, file, {
        model: demoAuthor(),
        now,
        specialists: { model, ...grant },
      });
      return result.research?.state ?? result.phase;
    } finally {
      b.close();
    }
  };
  const isolate = async () => {
    for (const [i, expected] of [
      "failed",
      "repair trial",
      "completed",
      "completed",
      "failed",
    ].entries()) {
      const result = await run(recoveryModel(i === 4));
      assert.equal(result, expected);
    }
    assert.equal(view().recovery!.cases[0].state, "rolled back");
  };
  const edit = () => view().recovery!.rewrites!.cases[0];
  return {
    open,
    run,
    view,
    read,
    save,
    boards,
    packet,
    config,
    feed,
    now,
    file,
    isolate,
    edit,
  };
}

test("the rewritten specialist is a real graph revision with evidence and a manual draft on both arms", async () => {
  const k = fixture();
  await k.isolate();
  const id = k.view().recovery!.cases[0].id;
  const plan = k.read((b) => b.get(status(b, k.now)!.trials[0].id));
  const sealed = digest(plan);
  assert.equal(await k.run(), "rewrite trial");
  const artifact = k.read((b) => inspectEdit(b, id));
  assert.equal(artifact.revision, compile(artifact.workflow).revision);
  assert.equal(artifact.version.slice(0, 10), k.edit().revision);
  const before = [plan.baseline, plan.candidate].find(
    (g) => compile(g).revision === artifact.original,
  )!;
  const original = chain(before).agents[1];
  const changed = chain(artifact.workflow).agents[1];
  assert.ok(changed.purpose.startsWith(original.purpose));
  assert.ok(changed.purpose.includes(exampleEdit.instruction));
  const clone = structuredClone(artifact.workflow);

  for (const node of clone.nodes)
    if (node.kind === "agent" && node.id === original.id)
      node.purpose = original.purpose;
  assert.deepEqual(clone, before);
  const arms = new Set<string>();
  for (const row of k.feed.rows.slice(4, 10)) {
    assert.equal(await k.run(), "completed");
    const result = k.packet(row.id);
    assert.ok(
      "workflow" in result &&
        result.workflow &&
        result.modified &&
        result.edits,
    );
    assert.equal(result.state, "manual review");
    assert.equal(result.modified, compile(result.workflow).revision);
    assert.equal(result.edits[0].version, artifact.version);
    assert.notEqual(result.revision, result.modified);
    assert.equal(JSON.parse(result.notes[1].value).value, row.owner);
    assert.equal(
      JSON.parse(result.notes[1].value).source,
      row.evidence.owner.source,
    );
    assert.equal(
      result.draft!.subject,
      before.nodes
        .find((n) => n.kind === "draft")!
        .subject.replace("{{opening}}", row.opening)
        .replace("{{company}}", row.company),
    );
    arms.add(result.arm!);
  }
  assert.equal(arms.size, 2);
  assert.equal(k.packet().ready!.length, 6);
  for (const r of k.feed.rows.slice(0, 4))
    assert.equal(k.packet(r.id).state, "unavailable");
  assert.equal(
    k.read((b) => digest(b.get(plan.id))),
    sealed,
  );
  assert.equal(k.edit().successes, 6);
  assert.equal(k.view().rounds[0].research!.available, 6);
  assert.equal(k.view().recovery!.rewrites!.used, 5);
  assert.equal(k.view().allowance!.used, 30);
  assert.equal(await k.run(), "daily limit");
  assert.doesNotMatch(
    JSON.stringify(k.read((b) => b.history(300))),
    /Example owner|C-00|cautious finding|Confirm hiring responsibility/,
  );
});

test("a late bad citation quarantines all edited results without restoring previous withdrawals", async () => {
  const k = fixture();
  await k.isolate();
  assert.equal(await k.run(), "rewrite trial");
  assert.equal(await k.run(), "completed");
  assert.equal(await k.run(), "completed");
  assert.equal(k.packet().ready!.length, 2);
  assert.equal(await k.run(rewriteModel(true)), "failed");
  assert.equal(k.edit().state, "rolled back");
  assert.equal(k.edit().reason, "regression");
  assert.equal(k.packet().ready!.length, 0);
  assert.equal(k.view().rounds[0].research!.available, 0);
  assert.equal(k.view().rounds[0].research!.isolated, 153);
  assert.equal(await k.run(), "isolated");
  assert.equal(k.view().recovery!.rewrites!.used, 5);
  assert.equal(k.view().allowance!.used, 21);
  for (const row of k.feed.rows.slice(0, 7))
    assert.equal(k.packet(row.id).state, "unavailable");
  const forged = k.view();
  forged.rounds[0].research!.available = 1;
  assert.equal(activitySchema.safeParse(forged).success, false);
});

test("editing and using a changed step require both independent grants and a delegated mission", async () => {
  const k = fixture(),
    config = k.config;
  for (const patch of [
    { workflow: start() },
    { specialistSessions: undefined },
    { repairSessions: undefined },
    { rewriteSessions: { daily: 4, total: 5 } },
  ])
    assert.equal(
      missionSchema.safeParse({ ...config, ...patch }).success,
      false,
    );
  await k.isolate();
  const campaign = k.read((b) => status(b, k.now)!.trials[0].id);
  const grants = [
    { rewrite: false, repair: true, scope: "mission" },
    { rewrite: true, repair: false, scope: "mission" },
    { rewrite: true, repair: true, scope: campaign },
  ];
  for (const grant of grants)
    assert.equal(await k.run(rewriteModel(), grant), "isolated");
  assert.equal(k.view().recovery!.rewrites!.used, 0);
  assert.equal(await k.run(), "rewrite trial");
  for (const grant of grants)
    assert.equal(await k.run(rewriteModel(), grant), "isolated");
  assert.equal(await k.run(), "completed");
  assert.equal(k.view().rounds[0].research!.available, 1);
  const id = k.edit().id;
  k.read((b) => b.recovery.stop(id, k.now.toISOString()));
  assert.equal(k.edit().state, "stopped");
  assert.equal(k.packet().ready!.length, 0);
  assert.equal(k.read((b) => inspectEdit(b, id)).case.state, "stopped");
  assert.equal(await k.run(), "isolated");
});

test("a change cannot invent tool permission, add a command, or pass an unverifiable field, source or timestamp", () => {
  const { feed } = rewriteConfig();
  const row = feed.rows[0],
    stamp = row.evidence.owner;
  const proof = {
    finding: "Confirm ownership.",
    value: row.owner,
    source: stamp.source,
    observedAt: stamp.observedAt,
  };
  const valid = (patch: object, called = ["team_owner"]) =>
    verifyCitation(
      "team_owner",
      row,
      called,
      JSON.stringify({ ...proof, ...patch }),
    );
  assert.ok(valid({}));
  assert.ok(!valid({}, ["company_profile"]));
  for (const patch of [
    { value: "Other" },
    { source: "invented" },
    { observedAt: "2026-01-02T01:00:00.000Z" },
    { finding: "  " },
    { extra: "private" },
  ])
    assert.ok(!valid(patch));
  assert.throws(() =>
    revisedGraph(start(), new Map([["read_role", exampleEdit]])),
  );
  assert.throws(() =>
    revisedGraph(start(), new Map([["unknown", exampleEdit]])),
  );
  for (const patch of [
    { tool: "company_profile" },
    { instruction: "too short" },
    { shell: "anything" },
    { next: "stop" },
    { tools: [] },
    { model: "other/provider" },
  ])
    assert.ok(!editSchema.safeParse({ ...exampleEdit, ...patch }).success);
});

test("a paused supervisor and competing worker cannot revive an in-flight edit or double-charge", async () => {
  const k = fixture();
  await k.isolate();
  const started = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  let prompt = "";
  const task = k.run(
    mockModel(async ({ lastUserMessage }) => {
      prompt = lastUserMessage!;
      started.resolve();
      await release.promise;
      return "Do not apply.";
    }),
  );
  try {
    await started.promise;
    assert.equal(k.edit().state, "testing");
    assert.match(prompt, /studio.evidence-edit/);
    assert.doesNotMatch(
      prompt,
      /Example owner|C-00|Synthetic overflow|fixture\/offline|fixture\/|map_team/,
    );
    assert.equal(await k.run(), "isolated");
    k.read((b) => {
      pauseMission(b, true);
      pauseMission(b, false);
    });
    assert.equal(await k.run(), "isolated");
  } finally {
    release.resolve();
  }
  assert.equal(await task, "rewrite interrupted");
  assert.equal(k.edit().reason, "interrupted");
  assert.equal(k.view().recovery!.rewrites!.used, 5);
  assert.equal(k.view().allowance!.used, 12);
});
test("an inaccurate synthetic citation or unauthorized proposed tool leaves the route isolated", async () => {
  for (const testTool of [false, true]) {
    const k = fixture();
    await k.isolate();
    const model = testTool
      ? mockModel(({ toolResults }) =>
          toolResults.length
            ? "Done"
            : {
                toolCalls: [
                  {
                    name: "revise_step",
                    input: { ...exampleEdit, tool: "role_source" },
                  },
                ],
              },
        )
      : rewriteModel(true);
    assert.equal(await k.run(model), "rewrite blocked");
    assert.equal(k.edit().passed, 0);
    assert.equal(k.edit().reproduced, testTool ? 0 : 1);
    assert.equal(k.view().recovery!.rewrites!.used, 5);
    assert.equal(await k.run(), "isolated");
    assert.equal(k.view().rounds[0].research!.isolated, 156);
  }
});

test("a hold introduced on the first post-edit company interrupts the trial and stops redispatch", async () => {
  const k = fixture();
  await k.isolate();
  assert.equal(await k.run(), "rewrite trial");
  const company = k.feed.rows[4];
  const model = mockModel(() => {
    company.evidence.hold.status = "blocked";
    k.save();
    return "Abort.";
  });
  assert.equal(await k.run(model), "interrupted");
  assert.equal(k.edit().state, "rolled back");
  assert.equal(k.edit().reason, "interrupted");
  assert.equal(await k.run(), "isolated");
  assert.equal(k.packet(company.id).state, "unavailable");
  assert.equal(k.packet().ready!.length, 0);
});

test("a refreshed posting retains the actual cited observation, and a changed owner removes the packet everywhere", async () => {
  const k = fixture(true);
  await k.isolate();
  assert.equal(await k.run(), "rewrite trial");
  assert.equal(await k.run(), "completed");
  const id = k.packet().ready![0].companyId;
  const first = k.packet(id);
  assert.ok("cited" in first && first.cited);
  const at = first.cited[0].at;
  k.now.setUTCMinutes(12);
  const updated = k.now.toISOString();
  for (const board of k.boards.snapshots.boards) board.at = updated;
  const review = k.boards.evidence.accounts.find((a) => a.id === id)!
    .reviews![0];
  for (const p of review.proof!) p.at = updated;
  k.save();
  async function refresh() {
    const b = k.open();
    try {
      await runFiles(b, k.file, { now: k.now });
    } finally {
      b.close();
    }
  }
  await refresh();
  const kept = k.packet(id);
  assert.ok("cited" in kept && kept.cited);
  assert.equal(kept.evidence.owner.observedAt, updated);
  assert.equal(kept.cited[0].at, at);
  assert.equal(k.packet().ready!.length, 1);
  assert.equal(k.view().rounds[0].research!.available, 1);
  review.owner = "A new owner";
  review.route!.recipient = review.owner;
  k.save();
  await refresh();
  assert.equal(k.packet(id).state, "unavailable");
  assert.equal(k.packet().ready!.length, 0);
  assert.equal(k.view().rounds[0].research!.available, 0);
});
test("the same revision stays retired across later campaigns, daily and lifetime limits survive restart", () => {
  const k = fixture(),
    path = chain(start()).agents;
  const target = (i: number) =>
    targets(digest(k.config), "campaign" + i, i, path)[1];
  const at = () => k.now.toISOString(),
    budget = k.config.rewriteSessions!;
  const reserve = (i: number) =>
    k.read((b) =>
      b.recovery.rewrites.reserve(
        target(i),
        compile(start()).revision,
        budget,
        at(),
        () => true,
      ),
    );
  const settle = (i: number, lease: string, passed: number) =>
    k.read((b) =>
      b.recovery.rewrites.settle(target(i).key, lease, at(), () => true, {
        edit: exampleEdit,
        reproduced: 2,
        passed,
      }),
    );
  const lease = reserve(1)!;
  assert.equal(settle(1, lease, 1), "blocked");
  assert.equal(reserve(2), undefined);
  k.now.setUTCDate(3);
  const next = reserve(2)!;
  assert.ok(next);
  assert.equal(settle(2, next, 2), "blocked");
  k.now.setUTCDate(4);
  assert.equal(reserve(3), undefined);
  assert.equal(k.read((b) => b.recovery.rewrites.prior(target(3))).length, 2);
});
test("the rehearsal report distinguishes new packets from old withdrawals without disclosing the edit", async () => {
  const r = await rewriteDrill();
  assert.deepEqual(
    r,
    (await import("../../app/agents/example-rewrite.json")).default,
  );
  assert.doesNotMatch(
    JSON.stringify(r),
    /cautious finding|C-000|Example owner|verified owner record|map_team/,
  );
  const edit = r.recovery!.rewrites!.cases[0];
  assert.equal(edit.state, "active");
  for (const change of [
    { successes: 5 },
    { passed: 1 },
    { id: "ab1234cdef" },
    { tool: "company_profile" },
    { instruction: "hidden" },
    { state: "stopped" },
  ]) {
    const copy: typeof r = structuredClone(r);
    Object.assign(copy.recovery!.rewrites!.cases[0], change);
    assert.equal(activitySchema.safeParse(copy).success, false);
  }
});

test("a running supervisor reopens the queue under the tested specialist without a manual dispatch or a new signal", async () => {
  const k = fixture();
  await k.isolate();
  const b = k.open();
  const stop = new AbortController();
  const timeout = setTimeout(() => stop.abort(), 15000);
  const events: string[] = [];
  try {
    await supervise(
      b,
      k.file,
      {
        now: k.now,
        model: demoAuthor(),
        specialists: {
          model: rewriteModel(),
          scope: "mission",
          repair: true,
          rewrite: true,
        },
      },
      stop.signal,
      (r) => {
        events.push(
          (r as { research?: { state: string } }).research?.state ?? "missing",
        );
        if (events.length === 3) stop.abort();
      },
      10,
    );
    assert.deepEqual(events, ["rewrite trial", "completed", "completed"]);
    assert.equal(k.edit().state, "active");
    assert.equal(k.packet().ready!.length, 2);
    assert.equal(k.view().rounds[0].research!.isolated, 0);
    assert.equal(k.view().rounds[0].research!.pending, 154);
  } finally {
    clearTimeout(timeout);
    b.close();
  }
});

test("a stop on an upstream rule invalidates the dependent edit probe even when the editing lease is still live", () => {
  const k = fixture(),
    b = k.open();
  try {
    const chainSteps = chain(start()).agents;
    const path = targets(digest(k.config), "campaign", 1, chainSteps);
    const session = b.recovery,
      at = k.now.toISOString();
    const trial = (i: number) => {
      const t = path[i];
      session
        .route(path)
        .finish("failed", at, { step: t.agent, cause: "long" });
      const lease = session.reserve(
        t.key,
        { daily: 10, total: 10 },
        at,
        () => true,
      )!;
      assert.equal(
        session.settle(t.key, lease, at, () => true, {
          rule: "brief",
          reproduced: 2,
          passed: 2,
        }),
        "trial",
      );
    };
    trial(0);
    session.route(path).finish("completed", at);
    trial(1);
    session
      .route(path)
      .finish("failed", at, { step: path[1].agent, cause: "long" });
    const pending = session.route(path);
    const c = pending.editable!;
    assert.equal(c.agent, path[1].agent);
    const lease = session.rewrites.reserve(
      c,
      "baseline",
      { daily: 5, total: 5 },
      at,
      pending.prerequisites,
    )!;
    assert.ok(lease && pending.prerequisites());
    session.stop(path[0].key.slice(0, 10), at);
    assert.ok(!pending.prerequisites());
    assert.equal(
      session.rewrites.settle(c.key, lease, at, pending.prerequisites, {
        edit: exampleEdit,
        passed: 2,
        reproduced: 2,
      }),
      "blocked",
    );
    assert.equal(session.rewrites.get(c.key)!.view.reason, "interrupted");
  } finally {
    b.close();
  }
});

test("a tooling fault during a previously successful rule stays isolated for a person", async () => {
  const k = fixture();
  assert.equal(await k.run(recoveryModel()), "failed");
  assert.equal(await k.run(recoveryModel()), "repair trial");
  assert.equal(await k.run(recoveryModel()), "completed");
  // No evidence invocation at the corrected step is a tool fault.
  assert.equal(await k.run(mockModel(() => "unsubstantiated")), "failed");
  assert.equal(await k.run(), "isolated");
  assert.equal(k.view().recovery!.rewrites!.used, 0);
});

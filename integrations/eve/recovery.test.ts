import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockModel } from "eve/evals";
import { activitySchema, type Activity } from "../../app/agents/activity";
import { chain, start } from "../../app/agents/chain";
import { Book } from "./book";
import { demoAuthor, demoSpecialist, demoProposal } from "./demo";
import { compile, digest } from "./graph";
import { pauseMission, missionSchema, status, cycleMission } from "./mission";
import { report } from "./mission-report";
import { assignArm, evaluateOutcomes, type Receipt } from "./outcomes";
import { dispatchOne, packets } from "./queue";
import { recoveryConfig, recoveryDrill, recoveryModel } from "./recovery-drill";
import { targets } from "./recovery-store";
import { bindSpecialist } from "./specialist";
import { readPackets, runFiles, supervise } from "./supervise";
import type { Model } from "./operator";

function lab() {
  const { config, feed, now, context } = recoveryConfig();
  const dir = mkdtempSync(join(tmpdir(), "studio-adjust-"));
  const file = join(dir, "mission.json");
  const save = () => {
    for (const [name, body] of Object.entries({
      mission: config,
      signals: feed,
      observations: [],
    }))
      writeFileSync(join(dir, name + ".json"), JSON.stringify(body));
  };
  save();
  const open = () => new Book(config.workspace, dir);
  const run = async (
    model: Model = recoveryModel(),
    repair = true,
    scope = "mission",
    author: Model = demoAuthor(),
  ) => {
    const b = open();
    try {
      return (
        await runFiles(b, file, {
          now,
          model: author,
          specialists: { model, scope, repair },
        })
      ).research?.state;
    } finally {
      b.close();
    }
  };
  const view = () => {
    const b = open();
    try {
      return report(b);
    } finally {
      b.close();
    }
  };
  return { config, feed, now, context, open, save, file, run, view };
}

test("an exact recovery drill exposes a rollback and excludes company text, private tools and invented counts", async () => {
  const r = await recoveryDrill();
  assert.deepEqual(
    r,
    (await import("../../app/agents/example-recovery.json")).default,
  );
  assert.deepEqual(
    r.recovery!.events.map((e) => e.state),
    ["isolated", "testing", "trial", "active", "rolled back"],
  );
  assert.equal(r.recovery!.used, 5);
  assert.equal(r.rounds[0].research!.available, 0);
  assert.equal(r.rounds[0].research!.pending, 0);
  assert.equal(r.rounds[0].research!.isolated, 156);
  const extra = structuredClone(r);
  extra.rounds[0].research!.isolated = 157;
  assert.equal(activitySchema.safeParse(extra).success, false);
  assert.equal(r.recovery!.cases[0].successes, 2);
  assert.doesNotMatch(
    JSON.stringify(r),
    /Synthetic overflow|Role brief|map_team|C-00|Example owner|fixture\/offline/,
  );
  for (const edit of [
    { successes: 55 },
    { state: "active" },
    { reproduced: 1 },
    { round: 2 },
    { step: 0 },
    { rule: "invented" },
    { output: "private" },
  ]) {
    const invalid: Activity = structuredClone(r);
    Object.assign(invalid.recovery!.cases[0], edit);
    assert.equal(activitySchema.safeParse(invalid).success, false);
  }
  const erased = structuredClone(r);
  erased.recovery!.events.splice(2, 1);
  assert.equal(activitySchema.safeParse(erased).success, false);
});
test("a fixed canvas, short repair allowance and mismatched provider never enable automatic corrections", () => {
  const { config } = recoveryConfig();
  assert.equal(
    missionSchema.safeParse({ ...config, workflow: start() }).success,
    false,
  );
  assert.equal(
    missionSchema.safeParse({
      ...config,
      repairSessions: { daily: 4, total: 20 },
    }).success,
    false,
  );
  assert.equal(
    missionSchema.safeParse({ ...config, specialistSessions: undefined })
      .success,
    false,
  );
  const agent = chain(start()).agents[0];
  assert.equal(
    bindSpecialist(agent, "example/permitted").model,
    "example/permitted",
  );
  assert.throws(() =>
    bindSpecialist({ ...agent, model: "example/other" }, "example/permitted"),
  );
  assert.throws(() => bindSpecialist(agent, "fixture/offline"));
});
test("an isolated step needs a separate grant and a fresh reservation before a new company can be used", async () => {
  const k = lab();
  assert.equal(await k.run(recoveryModel(), false), "failed");
  const other = k.open();
  try {
    const id = status(other, k.now)!.trials[0].id;
    assert.equal(await k.run(recoveryModel(), false), "isolated");
    assert.equal(await k.run(recoveryModel(), true, id), "isolated");
    assert.equal(await k.run("other/model"), "disabled");
    assert.equal(k.view().recovery!.used, 0);
    assert.equal(await k.run(), "repair trial");
    assert.equal(await k.run(recoveryModel(), false), "isolated");
    assert.equal(await k.run(), "completed");
    assert.equal(k.view().recovery!.cases[0].state, "active");
    assert.equal(k.view().allowance!.used, 6);
    const first = k.feed.rows[0].id,
      second = k.feed.rows[1].id;
    assert.equal(readPackets(other, k.file, first, k.now).state, "unavailable");
    assert.equal(
      readPackets(other, k.file, second, k.now).state,
      "manual review",
    );
    const c = k.view().recovery!.cases[0];
    other.recovery.stop(c.id, k.now.toISOString());
    other.recovery.stop(c.id, k.now.toISOString());
    assert.equal(
      k.view().recovery!.events.filter((e) => e.state === "stopped").length,
      1,
    );
    assert.equal(
      readPackets(other, k.file, second, k.now).state,
      "unavailable",
    );
    assert.equal(await k.run(), "isolated");
    assert.equal(k.view().recovery!.used, 5);
    assert.equal(k.view().rounds[0].research!.available, 0);
    assert.equal(other.research.progress(id).size, 2);
  } finally {
    other.close();
  }
});
test("a supervisor can diagnose and test between two companies without changing the signal file", async () => {
  const k = lab(),
    b = k.open();
  const stop = new AbortController(),
    events: string[] = [];
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    await supervise(
      b,
      k.file,
      {
        now: k.now,
        model: demoAuthor(),
        specialists: { model: recoveryModel(), scope: "mission", repair: true },
      },
      stop.signal,
      (result) => {
        const state = (result as { research?: { state: string } }).research
          ?.state;
        events.push(state ?? "missing");
        if (events.length === 4) stop.abort();
      },
      10,
    );
    assert.deepEqual(events, [
      "failed",
      "repair trial",
      "completed",
      "completed",
    ]);
    assert.equal(k.view().recovery!.cases[0].successes, 2);
    assert.equal(await k.run(recoveryModel(true)), "failed");
    assert.equal(k.view().recovery!.cases[0].state, "rolled back");
    assert.equal(k.view().rounds[0].research!.available, 0);
    assert.equal(await k.run(), "isolated");
    assert.equal(k.view().allowance!.used, 12);
    assert.doesNotMatch(
      JSON.stringify(b.history(120)),
      /Synthetic overflow|Fictional example|Example owner|C-00/,
    );
  } finally {
    clearTimeout(timer);
    b.close();
  }
});
test("the same failure must occur on both controls and treatment must use its evidence tool", async () => {
  for (const scenario of [
    "not reproduced",
    "tool omitted",
    "declined",
    "second control",
  ]) {
    const k = lab();
    assert.equal(await k.run(), "failed");
    let calls = 0;
    const m = mockModel(({ tools, toolResults, lastUserMessage }) => {
      const input = JSON.parse(lastUserMessage!);
      if (tools.some((t) => t.name === "propose_rule")) {
        assert.doesNotMatch(
          lastUserMessage!,
          /C-00|Role brief|map_team|Example owner|Synthetic overflow/,
        );
        if (toolResults.length) return "Done.";
        return {
          toolCalls: [
            {
              name: "propose_rule",
              input: { rule: scenario === "declined" ? "decline" : "one fact" },
            },
          ],
        };
      }
      calls++;
      if (!input.responseLimit) {
        if (
          scenario === "not reproduced" ||
          (scenario === "second control" && calls > 1)
        )
          return "Normal result.";
        return "x".repeat(2001);
      }
      if (scenario !== "tool omitted" && !toolResults.length)
        return { toolCalls: [{ name: tools[0].name }] };
      return "A short result.";
    });
    assert.equal(await k.run(m), "repair blocked");
    const c = k.view().recovery!.cases[0];
    assert.equal(c.reason, "inconclusive");
    assert.equal(c.passed, scenario === "second control" ? 1 : 0);
    assert.equal(k.view().recovery!.used, 5);
    assert.equal(await k.run(), "isolated");
  }
});
test("a concurrent controller cannot reserve a second test and a pause cancels the first", async () => {
  const k = lab();
  await k.run();
  const started = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  const task = k.run(
    mockModel(async () => {
      started.resolve();
      await release.promise;
      return "late";
    }),
  );
  try {
    await started.promise;
    assert.equal(k.view().recovery!.cases[0].state, "testing");
    assert.equal(await k.run(), "isolated");
    const b = k.open();
    try {
      pauseMission(b, true);
      assert.equal(k.view().recovery!.cases[0].reason, "interrupted");
      pauseMission(b, false);
      assert.equal(await k.run(), "isolated");
    } finally {
      b.close();
    }
  } finally {
    release.resolve();
  }
  assert.equal(await task, "repair interrupted");
  const r = k.view().recovery!;
  assert.equal(r.used, 5);
  assert.equal(r.cases[0].reason, "interrupted");
});
test("a new hold fences the first corrected company and invalidates the trial", async () => {
  const k = lab();
  await k.run();
  await k.run();
  const m = mockModel(() => {
    k.feed.rows[1].evidence.hold.status = "blocked";
    k.save();
    return "Changed permissions.";
  });
  assert.equal(await k.run(m), "interrupted");
  assert.equal(k.view().recovery!.cases[0].state, "rolled back");
  assert.equal(k.view().recovery!.cases[0].reason, "interrupted");
  assert.equal(k.view().rounds[0].research!.available, 0);
  assert.equal(await k.run(), "isolated");
});
test("a broken second step leaves a shorter experimental route available without granting repair", async () => {
  const k = lab(),
    program = demoProposal().graph;
  program.nodes = program.nodes.filter(
    (n) => n.kind !== "agent" || n.id === "read_role",
  );
  const step = program.nodes.find((n) => n.kind === "agent")!;
  step.next = "note";
  const revision = compile(program).revision;
  const author = mockModel(({ toolResults }) => {
    if (!toolResults.length) return { toolCalls: [{ name: "read_context" }] };
    if (toolResults.length === 1)
      return {
        toolCalls: [
          {
            name: "compare_graph",
            input: {
              workflow: JSON.stringify(program),
              hypothesis: "Use a single specialist on the proposed route.",
            },
          },
        ],
      };
    if (toolResults.length === 2)
      return { toolCalls: [{ name: "select_revision", input: { revision } }] };
    return "Ready.";
  });
  const b = k.open();
  try {
    await runFiles(b, k.file, { now: k.now, model: author });
    const id = status(b, k.now)!.trials[0].id;
    const firstA = k.feed.rows.findIndex((r) => assignArm(id, r.id) === "A");
    assert.ok(firstA >= 0);
    for (let i = 0; i < firstA; i++)
      assert.equal(await k.run(recoveryModel(), false), "completed");
    assert.equal(await k.run(recoveryModel(), false), "failed");
    assert.equal(await k.run(recoveryModel(), false), "completed");
    const ready = readPackets(b, k.file, undefined, k.now).ready!;
    assert.ok(ready.length > 0 && ready.every((p) => p.arm === "B"));
    assert.equal(k.view().recovery!.used, 0);
    assert.equal(k.view().recovery!.cases[0].step, 2);
  } finally {
    b.close();
  }
});
test("a lost recovery lease charges its full budget across restarts and never authorizes a late correction", async () => {
  const k = lab();
  await k.run();
  const b = k.open();
  const id = status(b, k.now)!.trials[0].id;
  const path = targets(digest(k.config), id, 1, chain(start()).agents);
  const c = b.recovery.route(path).pending!;
  const at = k.now.toISOString(),
    budget = k.config.repairSessions!;
  const lease = b.recovery.reserve(c.key, budget, at, () => true)!;
  assert.ok(lease);
  b.close();
  k.now.setUTCDate(3);
  const other = k.open();
  try {
    other.recovery.reconcile(k.now.toISOString());
    assert.equal(
      other.recovery.settle(c.key, lease, at, () => true, {
        rule: "brief",
        reproduced: 2,
        passed: 2,
      }),
      "interrupted",
    );
    assert.equal(await k.run(), "isolated");
    assert.equal(k.view().recovery!.cases[0].reason, "interrupted");
    assert.equal(k.view().recovery!.used, 5);
    assert.equal(k.view().recovery!.usedToday, 0);
  } finally {
    other.close();
  }
});
test("successful canaries never rescue a business winner from a disrupted experiment", async () => {
  const k = lab();
  await k.run();
  await k.run();
  await k.run();
  const b = k.open();
  try {
    const id = status(b, k.now)!.trials[0].id;
    const exp = b.get(id).experiment;
    const receipts: Receipt[] = [];
    for (const companyId of exp.companyIds.slice(2)) {
      const arm = assignArm(id, companyId);
      receipts.push({
        companyId,
        id: "seen" + companyId,
        arm,
        kind: "contacted",
        at: k.now.toISOString(),
      });
      if (arm === "B")
        receipts.push({
          companyId,
          id: "interest" + companyId,
          arm,
          kind: "qualified",
          at: k.now.toISOString(),
        });
    }
    k.now.setUTCDate(10);
    assert.equal(
      evaluateOutcomes({ ...exp, receipts }, k.now.toISOString()).decision,
      "B",
    );
    const fresh = structuredClone(k.feed);
    fresh.asOf = k.now.toISOString();
    for (const r of fresh.rows)
      for (const value of Object.values(r.evidence))
        value.observedAt = fresh.asOf;
    await cycleMission(b, k.config, {
      now: k.now,
      feed: fresh,
      observations: [{ campaign: id, receipts }],
    });
    const result = b.outcome(id, k.now.toISOString());
    assert.equal(result.decision, "inconclusive");
    assert.match(result.reason, /incident/);
    assert.equal(report(b).rounds[0].selection, "none");
    assert.equal(status(b, k.now)!.baseline, exp.revisionA);
    assert.equal(b.lessons()[0].decision, "inconclusive");
  } finally {
    b.close();
  }
});
test("the same failure in a new campaign remembers withdrawn rules, respects daily and lifetime caps, and stays scoped to the exact step", () => {
  const { config, now } = recoveryConfig();
  const book = new Book(config.workspace, null),
    s = book.recovery,
    budget = config.repairSessions!;
  const steps = chain(start()).agents;
  const at = () => now.toISOString();
  function isolate(i: number) {
    const path = targets(digest(config), "campaign" + i, i, steps);
    s.route(path).finish("failed", at(), { cause: "empty", step: "read_role" });
    return path;
  }
  try {
    const original = isolate(1);
    const key = original[0].key;
    const first = s.reserve(key, budget, at(), () => true)!;
    assert.equal(
      s.settle(key, first, at(), () => true, {
        rule: "one fact",
        reproduced: 2,
        passed: 2,
      }),
      "trial",
    );
    s.route(original).finish("failed", at(), {
      step: "read_role",
      cause: "long",
    });
    const next = isolate(2)[0];
    assert.equal(s.prior(next)[0].state, "rolled back");
    const changed = structuredClone(steps);
    changed[0].purpose = "Check different facts.";
    assert.equal(
      s.prior(targets(digest(config), "other", 3, changed)[0]).length,
      0,
    );
    assert.equal(
      s.reserve(next.key, budget, at(), () => true),
      undefined,
    );
    now.setUTCDate(3);
    const second = s.reserve(next.key, budget, at(), () => true)!;
    assert.ok(second);
    assert.equal(
      s.settle(next.key, second, at(), () => true, {
        rule: "brief",
        reproduced: 1,
        passed: 0,
      }),
      "blocked",
    );
    now.setUTCDate(4);
    const last = isolate(3)[0];
    assert.equal(
      s.reserve(last.key, budget, at(), () => true),
      undefined,
    );
    assert.equal(s.summary(budget, at()).used, 10);
  } finally {
    book.close();
  }
});

test("a denied tool isolates the step without spending any maintenance sessions", async () => {
  const k = lab();
  let calls = 0;
  const invalid = mockModel(() =>
    ++calls === 1
      ? { toolCalls: [{ name: "team_owner", input: {} }] }
      : "Discard the failure.",
  );
  assert.equal(await k.run(invalid), "failed");
  assert.equal(await k.run(), "isolated");
  const report = k.view();
  const c = report.recovery!.cases[0];
  assert.equal(c.cause, "tool");
  assert.equal(c.reason, "unsupported");
  assert.equal(report.recovery!.used, 0);
  assert.equal(report.rounds[0].research!.isolated, 159);
  assert.equal(report.rounds[0].research!.pending, 0);
});
test("a shared first step is isolated even when branches have different successors", () => {
  const { config, now } = recoveryConfig();
  const b = new Book(config.workspace, null);
  try {
    const agents = chain(start()).agents;
    const long = targets(digest(config), "same", 1, agents);
    const short = targets(digest(config), "same", 1, [
      { ...agents[0], next: "note" },
    ]);
    b.recovery
      .route(long)
      .finish("failed", now.toISOString(), {
        step: agents[0].id,
        cause: "long",
      });
    assert.equal(b.recovery.route(short).blocked, long[0].key);
    assert.equal(
      b.recovery.route(targets(digest(config), "other", 2, agents)).blocked,
      undefined,
    );
    assert.equal(
      b.recovery.route(
        targets(digest(config), "same", 1, [{ ...agents[0], tools: [] }]),
      ).blocked,
      undefined,
    );
  } finally {
    b.close();
  }
});
test("a previously withdrawn rule cannot reenter after the recent history fills up", () => {
  const { config, now } = recoveryConfig();
  const b = new Book(config.workspace, null);
  try {
    const agents = chain(start()).agents;
    const s = b.recovery,
      at = now.toISOString();
    const path = (i: number) =>
      targets(digest(config), "round-" + i, i, agents);
    const fault = { cause: "empty" as const, step: agents[0].id };
    const rule = { rule: "brief" as const, reproduced: 2, passed: 2 };
    const attempt = (i: number) => {
      const key = path(i)[0].key;
      const lease = s.reserve(key, { daily: 10, total: 10 }, at, () => true)!;
      return s.settle(key, lease, at, () => true, rule);
    };
    s.route(path(1)).finish("failed", at, fault);
    assert.equal(attempt(1), "trial");
    s.route(path(1)).finish("failed", at, fault);
    for (let i = 2; i <= 10; i++) s.route(path(i)).finish("failed", at, fault);
    const prior = s.prior(path(10)[0]);
    assert.equal(prior.length, 6);
    assert.ok(
      prior.some((c) => c.state === "rolled back" && c.rule === "brief"),
    );
    assert.equal(attempt(10), "blocked");
    assert.ok(s.route(path(10)).blocked);
  } finally {
    b.close();
  }
});
test("a different failed specialist interrupts a trial without blaming the new rule", async () => {
  const k = lab();
  assert.equal(await k.run(), "failed");
  assert.equal(await k.run(), "repair trial");
  assert.equal(await k.run(mockModel(() => "x".repeat(2001))), "failed");
  const cases = k.view().recovery!.cases;
  assert.equal(cases.find((c) => c.step === 1)?.state, "isolated");
  assert.equal(cases.find((c) => c.step === 2)?.reason, "interrupted");
});

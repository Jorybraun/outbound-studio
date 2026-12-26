import test from "node:test";
import assert from "node:assert/strict";
import { activitySchema } from "../../app/agents/activity";
import { start } from "../../app/agents/chain";
import { buildRoutes, proposal } from "./audience";
import {
  audienceAuthor,
  audienceConfig,
  audienceFeed,
  audienceFixture,
  focusLabel,
  proposalFor,
  sampleOutcomes,
  waveTime,
} from "./audience-drill";
import { type Book } from "./book";
import { dailyAuthor } from "./daily-drill";
import { demoSpecialist } from "./demo";
import { assess, compile } from "./graph";
import { missionSchema, status } from "./mission";
import { report } from "./mission-report";
import { readPackets, runFiles, supervise } from "./supervise";
import { assignArm } from "./outcomes";
const one = waveTime(1),
  two = waveTime(2);
const noRows =
  /fixture category|example\.invalid|Fictional manager|Imaginary systems|F-1-|F-2-/;

test("frozen membership handles a 4,800-company outcome without reopening company profiles", async (t) => {
  const f = audienceFixture();
  const sample = audienceFeed(1, 4800);
  f.save("signals", sample);
  await using(f, async (book) => {
    const result = await runFiles(book, f.file, {
      now: one,
      model: audienceAuthor(),
    });
    assert.equal(result.phase, "observing");
    const plan = book.get(status(book, one)!.trials[0].id);
    assert.equal(plan.audienceTest!.focusIds.length, 2400);
    const batch = sampleOutcomes(plan, sample);
    const snapshot = t.mock.method(book, "snapshot");
    const lease = book.acquire()!;
    assert.ok(lease);
    try {
      book.record(plan.id, batch[0].receipts, two.toISOString(), lease);
      const outcome = book.outcome(plan.id, two.toISOString());
      assert.equal(outcome.audiences!.guard, "reversal");
      assert.equal(
        outcome.audiences!.rest.A.assigned + outcome.audiences!.rest.B.assigned,
        2400,
      );
      assert.equal(snapshot.mock.calls.length, 0);
    } finally {
      book.release(lease);
    }
  });
});

const permission = () => ({ scope: "mission", model: demoSpecialist() });
const grant = {
  split: audienceConfig.audienceTest!,
  tools: audienceConfig.tools,
};
type Fixture = ReturnType<typeof audienceFixture>;

async function using<T>(f: Fixture, run: (b: Book) => Promise<T>) {
  const book = f.open();
  try {
    return await run(book);
  } finally {
    book.close();
  }
}
async function setup(director = false) {
  const f = audienceFixture();
  if (director)
    f.save("mission", {
      ...audienceConfig,
      directorSessions: { daily: 2, total: 8 },
    });
  const plan = await using(f, async (book) => {
    const result = await runFiles(book, f.file, {
      model: audienceAuthor(),
      now: one,
    });
    assert.equal(result.phase, "observing");
    assert.equal(report(book).allowance?.used, 0);
    return book.get(status(book, one)!.trials[0].id);
  });
  return { f, plan };
}

test("a split needs an explicit delegated mission, a usable budget and an immutable audience", () => {
  for (const wrong of [
    { tools: [] },
    { workflow: start() },
    { tools: ["team_owner"] },
    { tools: ["role_source", "company_profile"] },
    { audienceTest: { segments: [] } },
    { audienceTest: { segments: ["a", " a "] } },
    { audienceTest: { segments: ["a"], owner: "new" } },
    { specialistSessions: undefined },
    { specialistSessions: { daily: 2, total: 3 } },
  ])
    assert.equal(
      missionSchema.safeParse({ ...audienceConfig, ...wrong }).success,
      false,
    );
  const choice = proposalFor();
  for (const invalid of [
    { tools: [] },
    { tools: ["role_source", "role_source"] },
    { model: "other/model" },
    { next: "send" },
    { tools: ["email"] },
    { segments: ["other"] },
  ]) {
    assert.equal(
      proposal.safeParse({ ...choice, rest: { ...choice.rest, ...invalid } })
        .success,
      false,
    );
  }
  assert.throws(
    () => buildRoutes(choice, { ...grant, tools: ["role_source"] }),
    /mission tools/,
  );
  assert.throws(
    () =>
      buildRoutes(
        {
          ...choice,
          focus: {
            ...choice.focus,
            body: "  " + choice.rest.body.toUpperCase(),
          },
        },
        grant,
      ),
    /distinct/,
  );
  assert.throws(
    () =>
      buildRoutes(
        { ...choice, rest: { ...choice.rest, output: " Team brief " } },
        grant,
      ),
    /output/,
  );
  assert.throws(
    () =>
      buildRoutes(
        { ...choice, rest: { ...choice.rest, subject: "to: {{email}}" } },
        grant,
      ),
    /variables/,
  );
  const graph = buildRoutes(choice, grant);
  const evaluated = assess(graph, audienceFeed(1));
  for (const [i, d] of evaluated.decisions.entries()) {
    if (i >= 480) {
      assert.deepEqual(d.path, ["ingest_gate", "stop"]);
      assert.equal(d.draft, undefined);
      continue;
    }
    const key = i % 2 ? "rest" : "focus";
    assert.deepEqual(d.path, [
      "ingest_gate",
      "read_role",
      "map_team",
      "audience",
      key,
      key + "_note",
      "review",
    ]);
    assert.equal(d.status, "review");
  }
});

test("a missing audience spends no planning session and a thin randomized arm cannot register", async () => {
  const f = audienceFixture();
  await using(f, async (book) => {
    const run = () =>
      runFiles(book, f.file, { now: one, model: audienceAuthor() });
    const source = audienceFeed(1);
    source.rows.forEach((row) => (row.segment = focusLabel));
    f.save("signals", source);
    assert.equal((await run()).phase, "needs companies");
    assert.equal(status(book, one)!.sessions, 0);
    f.save("signals", audienceFeed(1, 120));
    assert.equal((await run()).phase, "needs companies");
    assert.equal(status(book, one)!.sessions, 1);
    assert.equal(book.assigned().size, 0);
    assert.equal((await run()).phase, "needs companies");
    assert.equal(status(book, one)!.sessions, 1);
    f.save("signals", audienceFeed(1));
    assert.equal((await run()).phase, "observing");
    // The smaller import held four additional IDs. A larger file cannot clear them.
    const held = audienceFeed(1, 120)
      .rows.slice(120)
      .map((row) => row.id);
    const expected = audienceFeed(1).rows.filter(
      (row) =>
        row.evidence.hold.status === "verified" && !held.includes(row.id),
    );
    assert.equal(expected.length, 476);
    assert.deepEqual(book.assigned(), new Set(expected.map((r) => r.id)));
    assert.equal(report(book).rounds[0].holds.hold, 8);
    f.save("mission", {
      ...audienceConfig,
      audienceTest: { segments: ["different"] },
    });
    await assert.rejects(run(), /Configuration differs/);
  });
});

test("the supervisor dispatches both specialist branches with their exact tools and withdraws a reclassified company", async () => {
  const { f, plan } = await setup();
  await using(f, async (book) => {
    const matched = new Set<string>();
    const source = audienceFeed(1);
    let affected = "";
    for (let i = 0; i < 20 && matched.size < 2; i++) {
      const result = await runFiles(book, f.file, {
        specialists: permission(),
        now: one,
      });
      assert.equal(result.research?.state, "completed");
      const row = source.rows[i];
      const packet = readPackets(book, f.file, row.id, one);
      assert.ok("notes" in packet && packet.notes && packet.draft);
      assert.equal(packet.state, "manual review");
      const arm = assignArm(plan.id, row.id);
      assert.equal(packet.arm, arm);
      assert.equal(packet.notes.length, 3);
      assert.match(packet.notes[2].value, /Received Team brief/);
      if (arm === "B") {
        affected = row.id;
        const key = row.segment === focusLabel ? "focus" : "rest";
        matched.add(key);
        const spec = proposalFor()[key];
        assert.equal(packet.notes[2].step, key);
        assert.equal(packet.notes[2].field, spec.output);
        assert.deepEqual(packet.notes[2].called, spec.tools);
        assert.equal(
          packet.draft.subject,
          spec.subject
            .replace("{{company}}", row.company)
            .replace("{{opening}}", row.opening),
        );
      } else assert.equal(packet.notes[2].step, "compose");
    }
    assert.equal(matched.size, 2);
    const before = report(book).rounds[0];
    assert.equal(before.A.contacted + before.B.contacted, 0);
    assert.equal(before.research!.completed * 3, before.research!.sessions);
    source.rows.find((r) => r.id === affected)!.segment = "changed";
    f.save("signals", source);
    assert.equal(readPackets(book, f.file, affected, one).state, "unavailable");
    await runFiles(book, f.file, { now: one });
    assert.equal(readPackets(book, f.file, affected, one).state, "unavailable");
    const after = report(book).rounds[0];
    assert.equal(after.research!.available, before.research!.available - 1);
    assert.deepEqual(after.audiences, before.audiences);
  });
});

for (const kind of ["coverage", "harm"] as const) {
  test(
    "a pooled lead with insufficient local safety cannot authorize another experiment · " +
      kind,
    async () => {
      const { f, plan } = await setup();
      const batch = sampleOutcomes(plan, audienceFeed(1), kind);
      f.save("signals", audienceFeed(2));
      f.save("observations", [...batch, ...batch]);
      await using(f, async (book) => {
        let called = false;
        const r = await runFiles(book, f.file, {
          model: audienceAuthor(() => {
            called = true;
            return proposalFor(true);
          }),
          now: two,
          specialists: permission(),
        });
        assert.equal(r.phase, "inconclusive");
        assert.equal(called, false);
        const current = status(book, two)!;
        const result = current.results[0];
        assert.equal(current.trials.length, 1);
        assert.equal(result.audiences!.pooled, "B");
        assert.equal(result.audiences!.guard, kind);
        assert.equal(result.decision, "inconclusive");
        assert.ok(result.arms.A.coverage! >= 0.8);
        assert.equal(report(book).rounds[0].available, 0);
        assert.equal(book.lessons()[0].audiences.guard, kind);
      });
    },
  );
}
test("a retained reversal changes the next graph after restart and a late opt-out suspends that experiment", async () => {
  const { f, plan } = await setup(true);
  const batch = sampleOutcomes(plan, audienceFeed(1));
  f.save("observations", batch);
  f.save("signals", audienceFeed(2));
  let latest = "";
  await using(f, async (book) => {
    let context = "",
      daily = "";
    const model = audienceAuthor((c) => {
      context = JSON.stringify(c);
      return proposalFor(true);
    });
    const director = dailyAuthor((work, history) => {
      daily = JSON.stringify({ work, history });
      return { order: "balanced", reason: "coverage", target: 1 };
    });
    const result = await runFiles(book, f.file, {
      model,
      director,
      now: two,
      specialists: permission(),
    });
    assert.equal(result.phase, "observing");
    assert.equal(result.research?.state, "completed");
    assert.match(daily, /"guard":"reversal"/);
    assert.match(context, /"guard":"reversal"/);
    assert.match(context, /Identify the company context/);
    assert.doesNotMatch(context, noRows);
    assert.doesNotMatch(daily, noRows);
    assert.doesNotMatch(daily, /Identify the company context|{{owner}}/);
    const state = status(book, two)!;
    assert.equal(state.trials.length, 2);
    assert.equal(state.trials[0].selected, undefined);
    assert.equal(state.results[0].audiences!.pooled, "B");
    latest = state.trials[1].id;
    const next = book.get(latest);
    assert.equal(compile(next.baseline).revision, plan.experiment.revisionA);
    assert.deepEqual(next.candidate, buildRoutes(proposalFor(true), grant));
    assert.equal(
      new Set([...next.experiment.companyIds, ...plan.experiment.companyIds])
        .size,
      960,
    );
    assert.equal(report(book).rounds[1].research?.available, 1);
  });
  await using(f, async (book) => {
    const { receipts } = batch[0];
    const late = {
      ...receipts[0],
      id: "late-hold",
      kind: "opt_out" as const,
      at: "2026-01-06T06:00:00.000Z",
    };
    f.save("observations", [{ ...batch[0], receipts: [...receipts, late] }]);
    const r = await runFiles(book, f.file, {
      now: two,
      specialists: permission(),
      model: audienceAuthor(),
    });
    assert.equal(r.phase, "lesson revoked");
    const current = report(book);
    assert.equal(current.sessions, 2);
    assert.equal(current.rounds[1].available, 0);
    assert.equal(current.rounds[1].research?.available, 0);
    assert.equal(
      readPackets(book, f.file, book.get(latest).experiment.companyIds[0], two)
        .state,
      "unavailable",
    );
    assert.equal(current.rounds[0].A.optOuts + current.rounds[0].B.optOuts, 1);
    assert.doesNotMatch(JSON.stringify(current), noRows);
  });
});

test("a consistent winner becomes the next control without revealing segment names in the planner context", async () => {
  const { f, plan } = await setup();
  f.save("observations", sampleOutcomes(plan, audienceFeed(1), "clear"));
  f.save("signals", audienceFeed(2));
  await using(f, async (book) => {
    let seen = "";
    const r = await runFiles(book, f.file, {
      now: two,
      model: audienceAuthor((c) => {
        seen = JSON.stringify(c);
        return proposalFor(true);
      }),
    });
    assert.equal(r.phase, "observing");
    const state = status(book, two)!;
    assert.equal(state.trials[0].selected, "B");
    assert.equal(state.results[0].audiences!.guard, "clear");
    assert.equal(state.results[1].revisionA, plan.experiment.revisionB);
    assert.deepEqual(book.get(state.trials[1].id).baseline, plan.candidate);
    assert.match(seen, /"segments":\["focus"\]/);
    assert.doesNotMatch(seen, noRows);
    assert.equal(report(book).rounds[0].selection, "B");
  });
});

test("reusing one retired template or leaving the underperforming specialist unchanged cannot open a follow-up", async () => {
  const { f, plan } = await setup();
  f.save("observations", sampleOutcomes(plan, audienceFeed(1)));
  f.save("signals", audienceFeed(2));
  const original = proposalFor(),
    next = proposalFor(true);
  const repeated = { ...next, focus: original.focus };
  const same = {
    ...next,
    rest: {
      ...next.rest,
      purpose: original.rest.purpose,
      tools: original.rest.tools,
    },
  };
  await using(f, async (book) => {
    for (const [i, payload] of [repeated, same, next].entries()) {
      const now = new Date(two.getTime() + i * 3600000);
      const r = await runFiles(book, f.file, {
        now,
        model: audienceAuthor(() => payload),
      });
      assert.equal(r.phase, i < 2 ? "planning failed" : "observing");
      assert.equal(status(book, now)!.trials.length, i < 2 ? 1 : 2);
    }
    assert.equal(book.assigned().size, 960);
    assert.equal(
      status(book, new Date(two.getTime() + 2 * 3600000))!.sessions,
      4,
    );
  });
});

test("aggregate imports recompute group safeguards and reject hidden rows or invented winners", async () => {
  const { f, plan } = await setup();
  f.save("observations", sampleOutcomes(plan, audienceFeed(1)));
  f.save("signals", audienceFeed(2));
  await using(f, async (book) => {
    await runFiles(book, f.file, { now: two });
    const good = report(book);
    assert.equal(good.rounds[0].audiences!.guard, "reversal");
    type Round = (typeof good.rounds)[number];
    const reject = (alter: (r: Round) => void) => {
      const bad = structuredClone(good);
      alter(bad.rounds[0]);
      assert.equal(activitySchema.safeParse(bad).success, false);
    };
    reject((t) => t.audiences!.focus.A.assigned++);
    reject((t) => (t.audiences!.guard = "clear"));
    reject((t) => (t.audiences!.pooled = "A"));
    reject((t) => t.audiences!.focus.tools.push("role_source"));
    reject((t) => (t.selection = "B"));
    reject((t) => (t.decision = "B"));
    reject((t) => Object.assign(t.audiences!.rest, { contact: "private" }));
    reject((t) => {
      t.decision = "pending";
      t.audiences!.pooled = "pending";
      t.audiences!.guard = "pending";
    });
    reject(
      (t) =>
        (t.audiences!.focus.B.qualified = t.audiences!.focus.B.assigned + 1),
    );
    assert.doesNotMatch(
      JSON.stringify(good),
      /\{\{|profiles|Team brief|Ownership check/,
    );
  });
});

test(
  "one standing supervisor revises the losing path, carries a clean winner forward and rolls back on new evidence",
  { timeout: 60000 },
  async () => {
    const f = audienceFixture();
    const clock = new Date(one);
    const stop = new AbortController();
    const frames: ReturnType<typeof report>[] = [];
    const contexts: string[] = [];
    const author = audienceAuthor((c) => {
      contexts.push(JSON.stringify(c));
      if (c.lessons.length < 2)
        return proposalFor(c.lessons.at(-1)?.audiences?.guard === "reversal");
      if (c.lessons.at(-1)?.decision !== "B") return {};
      const third = proposalFor(true);
      third.focus.body =
        "Hi {{owner}}, would a short list of engineers with examples of deployment work be useful for the {{opening}} search?";
      third.rest.body =
        "Hi {{owner}}, do you own {{opening}} hiring at {{company}}, or should I speak to a different team?";
      third.hypothesis =
        "A direct ownership question may improve qualification without increasing wrong-team replies.";
      return third;
    });
    await using(f, async (book) => {
      const deadline = setTimeout(() => stop.abort(), 40000);
      const batches: ReturnType<typeof sampleOutcomes> = [];
      try {
        await supervise(
          book,
          f.file,
          { now: clock, model: author, specialists: permission() },
          stop.signal,
          (r) => {
            if (
              !("phase" in r) ||
              !["observing", "lesson revoked"].includes(String(r.phase))
            )
              return stop.abort();
            const frame = report(book);
            frames.push(frame);
            const n = frames.length;
            if (n === 4 || frame.rounds.length !== n) return stop.abort();
            const experiment = book.get(status(book, clock)!.trials[n - 1].id);
            if (n <= 2) {
              batches.push(
                ...sampleOutcomes(
                  experiment,
                  book.snapshot(experiment.id),
                  n === 1 ? "reversal" : "clear",
                ),
              );
              clock.setTime(waveTime(n + 1).getTime());
              f.save("signals", audienceFeed(n + 1));
            } else {
              const receipts = batches[1].receipts;
              const attempted = receipts.find(
                (e) => e.arm === "B" && e.kind === "contacted",
              )!;
              receipts.push({
                ...attempted,
                id: "corrected-reply",
                kind: "wrong_team",
                at: new Date(
                  waveTime(2).getTime() + 4 * 86400000,
                ).toISOString(),
              });
            }
            f.save("observations", batches);
          },
          5,
        );
      } finally {
        clearTimeout(deadline);
      }
      assert.deepEqual(
        frames.map((r) => r.phase),
        ["observing", "observing", "observing", "lesson revoked"],
      );
      const [before, revise, carry, rollback] = frames;
      assert.equal(revise.rounds[0].audiences!.guard, "reversal");
      assert.equal(revise.baseline, before.baseline);
      assert.deepEqual(
        revise.rounds[1].audiences!.rest.tools,
        proposalFor(true).rest.tools,
      );
      assert.equal(carry.rounds[1].selection, "B");
      assert.equal(carry.rounds[1].b, carry.rounds[2].a);
      assert.equal(carry.baseline, carry.rounds[1].b);
      assert.equal(carry.rounds[2].research!.available, 1);
      assert.equal(rollback.rounds[1].decision, "inconclusive");
      assert.equal(rollback.rounds[2].research!.available, 0);
      assert.equal(rollback.rounds[2].available, 0);
      assert.equal(rollback.baseline, before.baseline);
      assert.equal(rollback.allowance!.used, 9);
      assert.equal(contexts.length, 3);
      assert.doesNotMatch(contexts.join(""), noRows);
      assert.equal(book.assigned().size, 1440);
      assert.doesNotMatch(JSON.stringify(rollback), noRows);
    });
  },
);

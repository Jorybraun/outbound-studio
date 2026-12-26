import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { mockModel } from "eve/evals";
import { activitySchema } from "../../app/agents/activity";
import { type Choice, choiceSchema } from "../../app/agents/daily";
import example from "../../app/agents/example-daily.json";
import {
  dailyFixture,
  dailyGrant,
  dailyAuthor,
  atHour,
  dailyDrill,
} from "./daily-drill";
import { saveExample } from "./discovery-drill";
import { missionSchema, pauseMission, status } from "./mission";
import { report } from "./mission-report";
import { supervise, runFiles } from "./supervise";
import { type Receipt, assignArm } from "./outcomes";
import { demoAuthor } from "./demo";
import { drillConfig, drillFeed } from "./mission-drill";
import { compile, type Graph } from "./graph";

const wait: Choice = { order: "wait", target: 0, reason: "risk" };
const balance = (target: number): Choice => ({
  order: "balanced",
  reason: "coverage",
  target,
});
const time = (h: number) => atHour(h).toISOString();
test("daily rehearsal survives five restarts, uses prior results and distinguishes research from buyer outcomes", async () => {
  const snapshot = await dailyDrill();
  assert.deepEqual(snapshot, example);
  const agenda = snapshot.daily!;
  const [now, before] = agenda.days;
  assert.deepEqual(
    [now.state, now.capacity, now.waiting, now.target, now.a, now.b],
    ["reached", 3, 95, 2, 1, 1],
  );
  assert.deepEqual(
    [before.state, before.target, before.completed],
    ["closed", 1, 1],
  );
  assert.equal(agenda.used, 2);
  assert.equal(agenda.usedToday, 1);
  assert.equal(now.checks, 2);
  assert.equal(now.events.filter((e) => e.action === "planned").length, 1);
  assert.equal(snapshot.allowance!.used, 9);
  assert.equal(snapshot.rounds[0].intake.held, 4);
  assert.equal(snapshot.rounds[0].research!.available, 3);
  assert.equal(
    snapshot.rounds[0].A.contacted + snapshot.rounds[0].B.contacted,
    0,
  );
  assert.doesNotMatch(
    JSON.stringify(snapshot),
    /manager|fixture\/|Sample Systems|fictional-|\.invalid|firm-|{{company}}|\.sqlite3/i,
  );
  for (const bad of [
    { completed: 3 },
    { target: 4 },
    { order: "wait" },
    { checks: 23 },
    { a: 3 },
    { waiting: 100000 },
    { events: [{ at: time(50), action: "completed", count: 1 }] },
  ]) {
    assert.equal(
      activitySchema.safeParse({
        ...snapshot,
        daily: { ...agenda, days: [{ ...now, ...bad }, before] },
      }).success,
      false,
    );
  }
  assert.equal(
    activitySchema.safeParse({ ...snapshot, daily: { ...agenda, used: 1 } })
      .success,
    false,
  );
  assert.equal(
    activitySchema.safeParse({
      ...snapshot,
      daily: { ...agenda, days: [before, now] },
    }).success,
    false,
  );
  assert.equal(
    activitySchema.safeParse({
      ...snapshot,
      daily: { ...agenda, nextAt: snapshot.checked },
    }).success,
    false,
  );
});
test(
  "a standing supervisor automatically starts the next day and wakes for a 01:15 experiment deadline without another file edit",
  { timeout: 20000 },
  async () => {
    const f = dailyFixture();
    f.fixture.config.days = 1;
    saveExample(f.dir, f.fixture);
    const book = f.open();
    const now = atHour(1.25);
    const stop = new AbortController();
    const deadline = setTimeout(() => stop.abort(), 15000);
    const seen: Array<{
      phase: string;
      nextAt: string;
      daily?: { state: string; completed: number };
    }> = [];
    try {
      await supervise(
        book,
        f.file,
        { ...dailyGrant(), now },
        stop.signal,
        (r) => {
          seen.push(r as (typeof seen)[number]);
          switch (seen.length) {
            case 1:
              now.setTime(+atHour(25));
              break;
            case 2:
              break; // The research queue itself must trigger the next pass.
            case 3:
              now.setTime(+atHour(25.25));
              break;
            default:
              stop.abort();
          }
        },
        10,
      );
      assert.deepEqual(
        seen.map((s) => s.phase),
        ["observing", "observing", "observing", "inconclusive"],
      );
      assert.deepEqual(
        seen.slice(0, 3).map((r) => r.daily?.completed),
        [1, 1, 2],
      );
      assert.equal(seen[2].nextAt, time(25.25));
      assert.equal(report(book).daily!.used, 2);
      assert.equal(report(book).rounds[0].research!.available, 0);
    } finally {
      clearTimeout(deadline);
      stop.abort();
      book.close();
    }
  },
);
test("a daily plan requires separate authorization and a matching model, including after the first dispatch", async () => {
  const f = dailyFixture(),
    book = f.open();
  const grants = dailyGrant();
  const run = (h: number, overrides: object) =>
    runFiles(book, f.file, { ...grants, now: atHour(h), ...overrides });
  try {
    assert.equal(
      missionSchema.safeParse({
        ...f.fixture.config,
        specialistSessions: undefined,
      }).success,
      false,
    );
    for (const overrides of [
      { director: undefined },
      { director: "example/wrong" },
      { specialists: undefined },
      { specialists: { ...grants.specialists, scope: "a".repeat(64) } },
    ]) {
      const r = await run(2, overrides);
      assert.equal(r.research, undefined);
      assert.equal(r.daily?.state, "blocked");
      assert.equal(r.daily!.issue, "permission");
    }
    assert.equal(report(book).daily!.used, 0);
    const first = await run(2, { director: dailyAuthor(() => balance(2)) });
    assert.equal(first.daily!.completed, 1);
    assert.equal(first.research?.more, true);
    assert.equal(
      (await run(3, { director: undefined })).daily!.state,
      "suspended",
    );
    assert.equal(report(book).allowance!.used, 3);
    const last = await run(4, {
      director: mockModel(() => {
        throw Error("must reuse the accepted plan");
      }),
    });
    assert.equal(last.daily!.completed, 2);
    assert.equal(last.daily!.state, "reached");
    assert.equal(last.research?.more, false);
    assert.equal(report(book).daily!.used, 1);
    assert.equal((await run(5, {})).research, undefined);
    assert.equal(report(book).allowance!.used, 6);
  } finally {
    book.close();
  }
});
test("the director has bounded tools and redacted receipts and can explicitly defer research", async () => {
  const f = dailyFixture(),
    book = f.open();
  let evidence = "";
  let names: string[] = [];
  try {
    book.note("mission", "mission check", { text: "private-internal-marker" });
    const director = mockModel(({ tools, toolResults }) => {
      names = tools.map((t) => t.name).sort();
      if (toolResults.length === 0)
        return { toolCalls: [{ name: "inspect_day" }] };
      if (toolResults.length === 1)
        return { toolCalls: [{ name: "read_history" }] };
      if (toolResults.length === 2) {
        evidence = JSON.stringify(toolResults.map((t) => t.output));
        return { toolCalls: [{ name: "set_plan", input: wait }] };
      }
      return "Waiting for review.";
    });
    const r = await runFiles(book, f.file, {
      ...dailyGrant(),
      director,
      now: atHour(1),
    });
    assert.equal(r.daily!.state, "deferred");
    assert.deepEqual(names, ["inspect_day", "read_history", "set_plan"]);
    assert.match(evidence, /studio.daily\/v1/);
    assert.match(evidence, /experiment registered/);
    assert.match(evidence, /"capacity":3/);
    assert.doesNotMatch(
      evidence,
      /private-internal-marker|Sample Systems|firm-|\.invalid|example manager|\.sqlite3|fictional-|{{/i,
    );
    assert.equal(
      (await runFiles(book, f.file, { ...dailyGrant(), now: atHour(2) }))
        .research,
      undefined,
    );
    assert.equal(report(book).daily!.used, 1);
    assert.equal(report(book).allowance!.used, 0);
  } finally {
    book.close();
  }
});
test("over-budget and fabricated choices cannot dispatch, repeated ticks cannot spend again", async () => {
  const f = dailyFixture(),
    book = f.open();
  try {
    for (const input of [
      { ...balance(1), company: "test" },
      balance(0),
      { ...wait, target: 1 },
      { ...balance(1), reason: "risk" },
    ])
      assert.equal(choiceSchema.safeParse(input).success, false);
    const r = await runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(1),
      director: dailyAuthor(() => balance(12)),
    });
    assert.equal(r.daily!.state, "blocked");
    await runFiles(book, f.file, { ...dailyGrant(), now: atHour(2) });
    assert.equal(report(book).daily!.used, 1);
    assert.equal(report(book).allowance!.used, 0);
    assert.equal(
      (await runFiles(book, f.file, { ...dailyGrant(), now: atHour(25) }))
        .research?.state,
      "completed",
    );
  } finally {
    book.close();
  }
});
test("failure uses the only slot and does not silently replace a company", async () => {
  const f = dailyFixture(),
    book = f.open();
  try {
    const grants = dailyGrant();
    const r = await runFiles(book, f.file, {
      ...grants,
      now: atHour(1),
      specialists: { scope: "mission", model: mockModel(() => " ".repeat(50)) },
    });
    assert.equal(r.research?.state, "failed");
    assert.equal(r.daily!.state, "reached");
    assert.equal(r.daily!.failed, 1);
    assert.equal(r.daily!.completed, 0);
    assert.equal(
      (await runFiles(book, f.file, { ...grants, now: atHour(2) })).research,
      undefined,
    );
    assert.equal(report(book).rounds[0].research!.available, 0);
    assert.equal(report(book).allowance!.used, 3);
  } finally {
    book.close();
  }
});

test(
  "identical concurrent checks preserve one daily decision, one reservation and one dispatch",
  { timeout: 15000 },
  async () => {
    const f = dailyFixture(),
      first = f.open(),
      second = f.open();
    const started = Promise.withResolvers<void>(),
      resume = Promise.withResolvers<void>();
    const now = atHour(1.25);
    const worker = mockModel(async ({ toolResults }) => {
      if (!toolResults.length) {
        started.resolve();
        await resume.promise;
        return { toolCalls: [{ name: "inspect_day" }] };
      }
      if (toolResults.length === 1)
        return { toolCalls: [{ name: "read_history" }] };
      if (toolResults.length === 2)
        return { toolCalls: [{ name: "set_plan", input: balance(1) }] };
      return "done";
    });
    const task = runFiles(first, f.file, {
      ...dailyGrant(),
      director: worker,
      now,
    });
    try {
      await started.promise;
      assert.equal(report(second).daily!.days[0].state, "planning");
      now.setTime(now.getTime() + 2000);
      const duplicate = await runFiles(second, f.file, {
        ...dailyGrant(),
        now,
      });
      assert.equal(duplicate.daily!.state, "planning");
      assert.equal(duplicate.research, undefined);
      resume.resolve();
      const result = await task;
      assert.equal(result.research?.state, "completed");
      assert.equal(report(second).daily!.used, 1);
      assert.equal(report(second).daily!.days[0].checks, 1);
      assert.equal(
        (await runFiles(second, f.file, { ...dailyGrant(), now })).research,
        undefined,
      );
      assert.equal(report(second).allowance!.used, 3);
    } finally {
      resume.resolve();
      await task;
      first.close();
      second.close();
    }
  },
);
test(
  "pause interrupts a live specialist and resuming cannot replace its spent slot",
  { timeout: 15000 },
  async () => {
    const f = dailyFixture(),
      book = f.open(),
      other = f.open();
    const started = Promise.withResolvers<void>(),
      finish = Promise.withResolvers<void>();
    const model = mockModel(async () => {
      started.resolve();
      await finish.promise;
      return "after cancellation";
    });
    const run = runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(1),
      specialists: { scope: "mission", model },
    });
    try {
      await started.promise;
      assert.equal(report(other).daily!.days[0].running, 1);
      pauseMission(other, true);
      finish.resolve();
      assert.equal((await run).research?.state, "interrupted");
      assert.equal(report(other).daily!.days[0].interrupted, 1);
      assert.equal(report(other).daily!.days[0].state, "suspended");
      pauseMission(other, false);
      const resumed = await runFiles(other, f.file, {
        ...dailyGrant(),
        now: atHour(2),
      });
      assert.equal(resumed.daily!.state, "reached");
      assert.equal(resumed.research, undefined);
      assert.equal(report(other).daily!.used, 1);
      assert.equal(report(other).rounds[0].research!.available, 0);
    } finally {
      finish.resolve();
      await run;
      book.close();
      other.close();
    }
  },
);
test("stale planning inputs consume one reservation and wake at the exact retry boundary", async () => {
  const f = dailyFixture(),
    book = f.open();
  f.fixture.config.directorSessions = { total: 2, daily: 2 };
  saveExample(f.dir, f.fixture);
  try {
    const path = join(f.dir, "observations.json");
    const director = dailyAuthor(() => {
      writeFileSync(path, "[{}]");
      return balance(1);
    });
    const stale = await runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(10.25),
      director,
    });
    assert.equal(stale.daily!.state, "blocked");
    assert.equal(stale.daily!.issue, "assessment");
    assert.equal(stale.research, undefined);
    writeFileSync(path, "[]");
    const hour = await runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(11),
    });
    assert.equal(hour.nextAt, time(11.25));
    assert.equal(hour.research, undefined);
    assert.equal(report(book).daily!.used, 1);
    const due = await runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(11.25),
    });
    assert.equal(due.research?.state, "completed");
    assert.equal(report(book).daily!.used, 2);
    const tomorrow = await runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(25),
    });
    assert.equal(tomorrow.daily!.state, "limited");
    assert.equal(tomorrow.daily!.issue, "planning allowance");
    assert.equal(tomorrow.research, undefined);
    assert.equal(report(book).daily!.usedToday, 0);
  } finally {
    book.close();
  }
});
test("a partial board refresh after midnight closes the old plan without authorizing new research", async () => {
  const f = dailyFixture(),
    book = f.open();
  f.fixture.config.discovery!.input = {
    mode: "public",
    refreshHours: 3,
    daily: 100,
    total: 200,
  };
  saveExample(f.dir, f.fixture);
  const { registry } = await import("./discovery-host");
  const data = new Map(
    f.fixture.snapshots.boards.map((b) => [b.board, b.data]),
  );
  const request: typeof fetch = async (url) =>
    Response.json(data.get(String(url).match(/fictional-\d+/)![0]));
  const boards = {
    request,
    fingerprint: registry(missionSchema.parse(f.fixture.config)).fingerprint,
  };
  try {
    for (let i = 0; i < 34; i++)
      await runFiles(book, f.file, { ...dailyGrant(), now: atHour(1), boards });
    assert.equal(report(book).daily!.days[0].completed, 1);
    const first = await runFiles(book, f.file, {
      ...dailyGrant(),
      now: atHour(25),
      boards,
    });
    assert.equal(first.refreshing, true);
    const snapshot = report(book);
    assert.equal(snapshot.daily!.days[0].state, "closed");
    assert.equal(snapshot.daily!.usedToday, 0);
    assert.equal(first.research, undefined);
  } finally {
    book.close();
  }
});
test("a hold on a completed packet withdraws visibility without erasing yesterday's completion", async () => {
  const f = dailyFixture(),
    book = f.open();
  try {
    await runFiles(book, f.file, { ...dailyGrant(), now: atHour(1) });
    const id = status(book, atHour(1))!.trials[0].id;
    const company = Array.from(book.research.progress(id).keys())[0];
    f.fixture.evidence.accounts.find(
      (a) => a.id === company,
    )!.suppression!.status = "blocked";
    saveExample(f.dir, f.fixture);
    await runFiles(book, f.file, { ...dailyGrant(), now: atHour(25) });
    const snapshot = report(book);
    assert.equal(snapshot.daily!.days[1].completed, 1);
    assert.equal(snapshot.rounds[0].research!.completed, 2);
    assert.equal(snapshot.rounds[0].research!.available, 1);
    assert.equal(snapshot.discovery!.held, 5);
  } finally {
    book.close();
  }
});
test(
  "a retained experimental winner shapes the next daily plan and a late opt-out suspends dependent work",
  { timeout: 30000 },
  async () => {
    const f = dailyFixture();
    const config = {
      ...drillConfig,
      workspace: f.fixture.config.workspace,
      directorSessions: { daily: 1, total: 4 },
      specialistSessions: { daily: 9, total: 30 },
    };
    const signals = join(f.dir, "signals.json"),
      input = join(f.dir, "observations.json");
    writeFileSync(f.file, JSON.stringify(config));
    writeFileSync(signals, JSON.stringify(drillFeed(1)));
    const first = f.open();
    let id = "",
      winner = "";
    const receipts: Receipt[] = [];
    try {
      const one = await runFiles(first, f.file, {
        ...dailyGrant(),
        model: demoAuthor(),
        now: atHour(0),
      });
      assert.equal(one.daily!.completed, 1);
      id = status(first, atHour(0))!.trials[0].id;
      const { experiment } = first.get(id);
      winner = experiment.revisionB;
      const contact = { A: 0, B: 0 };
      for (const companyId of experiment.companyIds) {
        const arm = assignArm(id, companyId);
        const receipt: Receipt = {
          id: "contact-" + companyId,
          companyId,
          arm,
          kind: "contacted",
          at: time(24),
        };
        receipts.push(receipt);
        if (++contact[arm] <= (arm === "B" ? 24 : 4))
          receipts.push({
            ...receipt,
            id: "qualified-" + companyId,
            kind: "qualified",
            at: time(25),
          });
      }
    } finally {
      first.close();
    }
    writeFileSync(signals, JSON.stringify(drillFeed(2)));
    writeFileSync(input, JSON.stringify([{ campaign: id, receipts }]));
    const book = f.open();
    try {
      let previousCount = 0,
        baseline = "",
        selected = "",
        directorLesson = "",
        directorHistory = "";
      const model = mockModel(({ toolResults }) => {
        if (toolResults.length === 0)
          return { toolCalls: [{ name: "read_context" }] };
        if (toolResults.length === 1) {
          const context = toolResults[0].output as {
            baseline: Graph;
            mission: { recentPlans: Array<{ completed: number }> };
          };
          previousCount = context.mission.recentPlans[0].completed;
          baseline = compile(context.baseline).revision;
          const graph = structuredClone(context.baseline);
          graph.nodes.find((n) => n.kind === "draft")!.body =
            "Hi {{owner}}, would a short engineering profile for {{company}} be useful for the {{opening}} search?";
          selected = compile(graph).revision;
          return {
            toolCalls: [
              {
                name: "compare_graph",
                input: {
                  workflow: JSON.stringify(graph),
                  hypothesis:
                    "A short role-specific profile can improve qualified conversations.",
                },
              },
            ],
          };
        }
        if (toolResults.length === 2)
          return {
            toolCalls: [
              { name: "select_revision", input: { revision: selected } },
            ],
          };
        return "Compared.";
      });
      const director = dailyAuthor((work, history) => {
        directorLesson = String(work.lesson);
        directorHistory = JSON.stringify(history.outcomes);
        return work.lesson === "B" && history.days[0].completed === 1
          ? balance(2)
          : wait;
      });
      const two = await runFiles(book, f.file, {
        ...dailyGrant(),
        model,
        director,
        now: atHour(192),
      });
      assert.equal(two.phase, "observing");
      assert.equal(baseline, winner);
      assert.equal(previousCount, 1);
      assert.equal(directorLesson, "B");
      assert.match(directorHistory, /"decision":"B"/);
      assert.doesNotMatch(
        directorHistory,
        /C-00|Example Manager|contact-B|{{|firm-|fixture\//,
      );
      assert.equal(two.daily!.lesson, "B");
      assert.equal(two.daily!.target, 2);
      assert.equal(two.daily!.completed, 1);
      assert.equal(report(book).rounds[1].research!.available, 1);
      const contact = receipts.find(
        (r) => r.kind === "contacted" && r.arm === "B",
      )!;
      receipts.push({
        ...contact,
        id: "correction",
        at: time(30),
        kind: "opt_out",
      });
      writeFileSync(input, JSON.stringify([{ campaign: id, receipts }]));
      const correction = await runFiles(book, f.file, {
        ...dailyGrant(),
        now: atHour(193),
      });
      assert.equal(correction.phase, "lesson revoked");
      assert.equal(correction.daily!.state, "suspended");
      assert.equal(correction.research, undefined);
      assert.equal(report(book).rounds[1].research!.available, 0);
      assert.equal(report(book).daily!.used, 2);
      assert.equal(report(book).allowance!.used, 6);
    } finally {
      book.close();
    }
  },
);

test("a forged ticket and a stale ticket cannot reserve the last slot twice across database connections", () => {
  const f = dailyFixture(),
    a = f.open(),
    b = f.open();
  const load = {
    campaign: "a".repeat(64),
    round: 1,
    waiting: 70,
    capacity: 3,
    lesson: "none" as const,
  };
  const stamp = time(1);
  const ok = () => true;
  try {
    const lease = a.daily.begin(load, stamp, { daily: 2, total: 3 }, true, ok)!;
    assert.equal(a.daily.settle(lease, stamp, ok, balance(1)), "working");
    const ticket = a.daily.ticket(load.campaign, stamp)!;
    assert.equal(
      b.daily.valid({ ...ticket, revision: "wrong" }, stamp, true),
      false,
    );
    assert.equal(
      b.daily.valid({ ...ticket, order: "assigned" }, stamp, true),
      false,
    );
    const claim = (book: typeof a, company: string) =>
      book.research.reserve(
        {
          company,
          campaign: load.campaign,
          revision: "b".repeat(64),
          sessions: 3,
        },
        ticket.day,
        { daily: 12, total: 12 },
        () => book.daily.valid(ticket, stamp, true),
      );
    const first = claim(a, "one");
    if (typeof first === "string") throw Error("First claim rejected");
    assert.equal(a.research.settle(first, null, ok), "failed");
    assert.equal(claim(b, "two"), "changed");
    assert.equal(b.daily.history()[0].failed, 1);
    assert.equal(b.daily.ticket(load.campaign, stamp), undefined);
    assert.equal(b.daily.valid(ticket, time(25), true), false);
  } finally {
    a.close();
    b.close();
  }
});

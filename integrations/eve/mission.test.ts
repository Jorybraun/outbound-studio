import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { mockModel } from "eve/evals";
import { Book } from "./book";
import { demoAuthor } from "./demo";
import { evidenceKeys, type Cohort } from "./graph";
import {
  cycleMission,
  pauseMission,
  status,
  type CycleInput,
  type Mission,
} from "./mission";
import { assignArm } from "./outcomes";

const at = (minutes: number) => new Date(Date.UTC(2026, 0, 2, 9, minutes));
const asOf = at(0).toISOString();

function controller(overrides: Partial<Mission> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "studio-mission-"));
  const mission: Mission = {
    format: "studio.mission/v1",
    workspace: "fixture-lab",
    source: { id: "fixture-board", openingAliases: ["job_title"] },
    objective: "Compare a shorter question with the original template.",
    maxAgeHours: 24,
    days: 7,
    maxPlanningSessions: 4,
    model: "fixture/offline",
    tools: ["role_source", "team_owner", "company_profile"],
    ...overrides,
  };
  const feed: Cohort = {
    format: "studio.cohort/v1",
    asOf,
    rows: Array.from({ length: 161 }, (_, i) => ({
      id: "C-" + i,
      company: "Fictional Workshop " + i,
      segment: "Example",
      owner: "Example owner " + i,
      opening: "Engineer",
      evidence: Object.fromEntries(
        evidenceKeys.map(({ id }) => [
          id,
          {
            status: "verified" as const,
            source: "fixture/" + id,
            observedAt: asOf,
          },
        ]),
      ),
    })),
  };
  feed.rows[160].evidence.hold.status = "blocked";

  // Each trigger uses a fresh connection to the same isolated operator store.
  async function open<T>(work: (book: Book) => T | Promise<T>) {
    const book = new Book(mission.workspace, dir);
    try {
      return await work(book);
    } finally {
      book.close();
    }
  }
  const tick = (minutes: number, changes: Partial<CycleInput> = {}) =>
    open((book) =>
      cycleMission(book, mission, {
        now: at(minutes),
        feed,
        observations: [],
        model: demoAuthor(),
        ...changes,
      }),
    );
  return { open, tick, feed };
}

test("a competing controller waits and duplicate triggers after restart never reassign a company", async () => {
  const { open, tick } = controller();
  await open(async (owner) => {
    const token = owner.acquire();
    assert.ok(token);
    try {
      assert.equal((await tick(0)).phase, "busy");
      assert.throws(() => pauseMission(owner, true), /active/);
      assert.equal(status(owner, at(0)), null);
    } finally {
      owner.release(token);
    }
  });
  assert.equal((await tick(0)).phase, "observing");
  assert.equal((await tick(0)).phase, "observing");
  const repeated = await tick(0);
  assert.ok("replayed" in repeated && repeated.replayed);
  await open((book) => {
    const state = status(book, at(180))!;
    assert.equal(state.sessions, 1);
    assert.equal(state.trials.length, 1);
    assert.equal(state.overdue, true);
    assert.equal(book.assigned().size, 160);
    assert.equal(book.assigned().has("C-160"), false);
    for (const action of [
      "planning",
      "proposal compared",
      "experiment registered",
    ])
      assert.equal(state.work.filter((log) => log.action === action).length, 1);
  });
  assert.equal((await tick(180)).phase, "observing");
  await open((book) => {
    const state = status(book, at(180))!;
    assert.equal(state.overdue, false);
    assert.equal(
      state.work.find((r) => r.action === "missed checks")?.payload.hours,
      2,
    );
  });
});

test("invalid source evidence and stale snapshots consume no sessions before recovery", async () => {
  const { open, tick, feed } = controller();
  const incomplete = structuredClone(feed);
  delete incomplete.rows[0].evidence.hold;
  assert.equal((await tick(0, { feed: incomplete })).phase, "source blocked");
  assert.equal((await tick(1500)).phase, "source expired");
  const fresh = structuredClone(feed);
  fresh.asOf = at(1500).toISOString();
  assert.equal((await tick(1500, { feed: fresh })).phase, "source expired");
  for (const row of fresh.rows)
    for (const signal of Object.values(row.evidence))
      signal.observedAt = fresh.asOf;
  assert.equal(
    (await tick(1500, { feed: fresh, model: undefined })).phase,
    "ready",
  );
  await open((book) => {
    assert.equal(status(book, at(1500))!.sessions, 0);
    assert.equal(book.assigned().size, 0);
  });
  assert.equal((await tick(1500, { feed: fresh })).phase, "observing");
  await open((book) => assert.equal(status(book, at(1500))!.sessions, 1));
});

test("input changed at commit rolls back assignments and the retry respects the reserved session", async () => {
  const { open, tick } = controller({ maxPlanningSessions: 2 });
  let checks = 0;
  const failed = await tick(0, {
    stillCurrent: () => {
      checks++;
      return false;
    },
  });
  assert.equal(failed.phase, "planning failed");
  assert.ok(checks > 0);
  await open((book) => {
    const state = status(book, at(0))!;
    assert.equal(state.sessions, 1);
    assert.equal(state.failures, 1);
    assert.deepEqual(state.trials, []);
    assert.equal(book.assigned().size, 0);
    assert.ok(state.work.some((entry) => entry.action === "proposal compared"));
    assert.ok(
      !state.work.some((entry) => entry.action === "experiment registered"),
    );
  });
  assert.equal((await tick(59)).phase, "retry scheduled");
  assert.equal((await tick(60)).phase, "observing");
  await open((book) => {
    const state = status(book, at(60))!;
    assert.equal(state.sessions, 2);
    assert.equal(state.failures, 0);
    assert.equal(state.trials.length, 1);
    const id = state.trials[0].id;
    assert.equal(book.get(id).experiment.startedAt, at(60).toISOString());
    assert.equal(book.snapshot(id).rows.length, 161);
  });
});

test("a proposed grant escalation fails and exhausting the session allowance survives restart", async () => {
  // demoAuthor proposes the full tool set. The mission allows only role_source.
  const { open, tick } = controller({
    tools: ["role_source"],
    maxPlanningSessions: 1,
  });
  assert.equal((await tick(0)).phase, "planning failed");
  assert.equal((await tick(60)).phase, "budget reached");
  await open((book) => {
    const state = status(book, at(60))!;
    const rejected = state.work.find(
      (entry) => entry.action === "proposal rejected",
    );
    assert.match(rejected?.payload.reason ?? "", /granted tools/);
    assert.equal(state.sessions, 1);
    assert.equal(book.assigned().size, 0);
    assert.deepEqual(state.trials, []);
  });
});

test("three unsuccessful Eve sessions suspend planning even when budget remains", async () => {
  const { open, tick } = controller({ maxPlanningSessions: 4 });
  for (const minute of [0, 60, 120]) {
    const result = await tick(minute, { model: mockModel("No proposal.") });
    assert.equal(result.phase, "planning failed");
  }
  assert.equal((await tick(180)).phase, "planning blocked");
  await open((book) => {
    assert.equal(status(book, at(180))!.sessions, 3);
    assert.equal(book.assigned().size, 0);
  });
});

test("pausing prevents planning but preserves opt-outs alongside a rejected observation batch", async () => {
  const { open, tick } = controller();
  assert.equal((await tick(0, { model: undefined })).phase, "ready");
  await open((book) => pauseMission(book, true));
  assert.equal((await tick(1)).phase, "paused");
  await open((book) => {
    assert.equal(status(book, at(1))!.sessions, 0);
    pauseMission(book, false);
  });
  assert.equal((await tick(2)).phase, "observing");
  const campaign = await open((book) => {
    pauseMission(book, true);
    return status(book, at(2))!.trials[0].id;
  });
  const companyId = "C-0",
    arm = assignArm(campaign, companyId);
  const receipts = [
    {
      id: "contact",
      companyId,
      arm,
      kind: "contacted",
      at: at(3).toISOString(),
    },
    { id: "stop", companyId, arm, kind: "opt_out", at: at(4).toISOString() },
  ];
  const valid = { campaign, receipts };
  assert.equal(
    (await tick(5, { observations: [null, valid] })).phase,
    "observations blocked",
  );
  assert.equal((await tick(5, { observations: [valid] })).phase, "paused");
  await open((book) => {
    const row = book
      .inspect(campaign, book.snapshot(campaign))
      .find((r) => r.companyId === companyId)!;
    assert.equal(row.status, "held");
    assert.equal(row.draft, undefined);
    assert.equal(
      book.outcome(campaign, at(5).toISOString()).arms[arm].optOuts,
      1,
    );
    pauseMission(book, false);
  });
  assert.equal((await tick(6)).phase, "observing");
  await open((book) => assert.equal(status(book, at(6))!.sessions, 1));
});

test("a tied trial with adequate exposure and no observed harm retains the control for the next cohort", async () => {
  const { tick, feed, open } = controller({ days: 1, maxAgeHours: 72 });
  await tick(0);
  const plan = await open((book) =>
    book.get(status(book, at(0))!.trials[0].id),
  );
  const receipts = plan.experiment.companyIds.map((companyId) => ({
    id: "receipt-" + companyId,
    companyId,
    arm: assignArm(plan.id, companyId),
    kind: "contacted",
    at: at(30).toISOString(),
  }));
  const more = structuredClone(feed);
  for (const row of more.rows) row.id = "second-" + row.id;
  const result = await tick(1500, {
    feed: more,
    observations: [{ campaign: plan.id, receipts }],
    model: undefined,
  });
  assert.equal(result.phase, "ready");
  await open((book) => {
    const s = status(book, at(1500))!;
    assert.equal(s.results[0].decision, "inconclusive");
    assert.equal(s.baseline, plan.experiment.revisionA);
    assert.equal(s.trials[0].selected, undefined);
    assert.ok(s.work.some((r) => r.action === "control retained"));
  });
});
test("a failed adapter check is retried within limits and a successful repair is reused after restart", async () => {
  const { tick, feed, open } = controller();
  const renamed = {
    ...feed,
    rows: feed.rows.map(({ opening, ...row }) => ({
      ...row,
      job_title: opening,
    })),
  };
  let calls = 0;
  const options = {
    model: undefined,
    feed: renamed,
    repair: async (alias: string) => {
      assert.equal(alias, "job_title");
      if (++calls === 1) throw Error("Check failed.");
      return { ticket: "OS-017-example", revision: "a".repeat(64) };
    },
  };
  assert.equal((await tick(0, options)).phase, "repair blocked");
  assert.equal((await tick(1, options)).phase, "repair blocked");
  assert.equal(calls, 1);
  assert.equal((await tick(60, options)).phase, "ready");
  assert.equal((await tick(120, options)).phase, "ready");
  assert.equal(calls, 2);
  await open((book) => assert.equal(status(book, at(120))!.sessions, 0));
});
test("a controller lease cannot write after another owner has taken over", async () => {
  const { open } = controller();
  await open((book) => {
    const old = book.acquire()!;
    book.release(old);
    const current = book.acquire()!;
    assert.throws(() => book.saveStanding(old, { phase: "spoof" }), /expired/);
    assert.equal(book.standing(), null);
    book.release(current);
  });
});
test("a newly failed conflict check suppresses an assigned draft across file updates", async () => {
  const { tick, feed, open } = controller();
  await tick(0);
  const updated = structuredClone(feed);
  updated.rows[1].evidence.conflict.status = "blocked";
  await tick(1, { feed: updated });
  await tick(2);
  await open((book) => {
    const id = status(book, at(2))!.trials[0].id;
    const row = book.inspect(id, book.snapshot(id))[1];
    assert.equal(row.status, "held");
    assert.equal(row.draft, undefined);
  });
});

test("mission receipts cannot bypass review and rollback through direct observation", async () => {
  const { tick, open } = controller();
  await tick(0);
  await open((book) => {
    const id = status(book, at(0))!.trials[0].id;
    assert.throws(
      () =>
        book.record(
          id,
          [
            {
              id: "outside",
              companyId: "C-0",
              arm: assignArm(id, "C-0"),
              at: at(1).toISOString(),
              kind: "contacted",
            },
          ],
          at(1).toISOString(),
        ),
      /active controller/,
    );
    assert.equal(
      book.outcome(id, at(1).toISOString()).arms.A.contacted +
        book.outcome(id, at(1).toISOString()).arms.B.contacted,
      0,
    );
  });
});

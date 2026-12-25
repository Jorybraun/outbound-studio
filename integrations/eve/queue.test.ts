import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mockModel } from "eve/evals";
import { Book } from "./book";
import { compile } from "./graph";
import { demoProposal, demoAuthor, demoSpecialist } from "./demo";
import { assignArm } from "./outcomes";
import { pauseMission, status } from "./mission";
import { drillConfig, drillFeed } from "./mission-drill";
import { report } from "./mission-report";
import { readPackets, runFiles, supervise } from "./supervise";
import type { Model } from "./operator";

function fixture(specialistSessions = { daily: 12, total: 24 }) {
  const dir = mkdtempSync(join(tmpdir(), "studio-queue-"));
  const file = join(dir, "mission.json");
  const board = join(dir, "signals.json");
  const observations = join(dir, "observations.json");
  const batch = drillFeed(1);
  batch.rows = batch.rows
    .filter(
      (row) =>
        row.owner &&
        Object.values(row.evidence).every((e) => e.status === "verified"),
    )
    .slice(0, 160);
  const now = new Date(batch.asOf);
  const config = { ...drillConfig, specialistSessions };
  const save = () => writeFileSync(board, JSON.stringify(batch));
  const record = (batches: unknown) =>
    writeFileSync(observations, JSON.stringify(batches));
  writeFileSync(file, JSON.stringify(config));
  save();
  record([]);
  const open = () => new Book(config.workspace, dir);
  const sql = (statement: string) => {
    const local = new DatabaseSync(join(dir, "studio-operator.sqlite3"));
    try {
      local.exec(statement);
    } finally {
      local.close();
    }
  };
  const host = (model: Model = demoSpecialist(), scope = "mission") => ({
    now,
    model: demoAuthor(),
    specialists: { model, scope },
  });
  async function tick(model?: Model, scope?: string) {
    const book = open();
    try {
      return await runFiles(book, file, host(model, scope));
    } finally {
      book.close();
    }
  }
  return {
    file,
    now,
    config,
    save,
    record,
    open,
    sql,
    host,
    tick,
    rows: batch.rows,
  };
}

test("the supervisor drains unchanged input across restarts with daily and lifetime reservations", async () => {
  const f = fixture({ daily: 6, total: 9 });
  const book = f.open();
  const stop = new AbortController();
  const results: string[] = [];
  const timeout = setTimeout(() => stop.abort(), 20000);
  try {
    await supervise(
      book,
      f.file,
      f.host(),
      stop.signal,
      (event) => {
        const r = event as { research?: { state: string } };
        results.push(r.research?.state ?? "missing");
        if (results.length === 3) stop.abort();
      },
      10,
    );
    assert.deepEqual(results, ["completed", "completed", "daily limit"]);
    const log = report(book);
    assert.deepEqual(
      log.work
        .filter((e) => e.action === "research completed")
        .map((e) => e.count),
      [2],
    );
    assert.equal(log.work.filter((e) => e.action === "check").length, 1);
    assert.deepEqual(log.allowance, {
      daily: 6,
      total: 9,
      used: 6,
      usedToday: 6,
    });
    assert.deepEqual(log.rounds[0].research, {
      completed: 2,
      available: 2,
      pending: 158,
      failed: 0,
      interrupted: 0,
      running: 0,
      sessions: 6,
    });
    assert.doesNotMatch(
      JSON.stringify(log),
      /Example owner|C-000|Offline tool sample|Role brief/,
    );
  } finally {
    clearTimeout(timeout);
    book.close();
  }
  assert.equal((await f.tick()).research?.state, "daily limit");
  f.now.setUTCDate(3);
  assert.equal((await f.tick()).research?.state, "completed");
  assert.equal((await f.tick()).research?.state, "mission limit");
  const resumed = f.open();
  try {
    const index = readPackets(resumed, f.file, undefined, f.now);
    assert.equal(index.ready?.length, 3);
    const plan = resumed.get(index.campaign!);
    for (const row of f.rows.slice(0, 3)) {
      const packet = readPackets(resumed, f.file, row.id, f.now);
      assert.equal(packet.state, "manual review");
      assert.ok("notes" in packet);
      const arm = assignArm(plan.id, row.id);
      assert.equal(packet.arm, arm);
      assert.equal(
        packet.revision,
        arm === "A" ? plan.experiment.revisionA : plan.experiment.revisionB,
      );
      assert.deepEqual(
        packet.notes?.map((n) => n.field),
        ["Role brief", "Team brief", "Talking point"],
      );
      assert.match(packet.notes![1].value, /Received Role brief/);
      assert.deepEqual(packet.notes![0].called, ["role_source"]);
      assert.equal(packet.draft?.subject, row.job_title + " at " + row.company);
    }
    assert.equal(report(resumed).allowance?.usedToday, 3);
    assert.doesNotMatch(
      JSON.stringify(resumed.history(100)),
      /Offline tool sample|Example owner/,
    );
  } finally {
    resumed.close();
  }
});

test("a wrong provider, missing authorization and an unrelated campaign cannot spend a session", async () => {
  const f = fixture();
  const book = f.open();
  try {
    const first = await runFiles(book, f.file, {
      now: f.now,
      model: demoAuthor(),
    });
    assert.equal(first.phase, "observing");
    assert.equal(first.research, undefined);
    assert.equal((await f.tick("wrong/provider")).research?.state, "disabled");
    assert.equal(
      (await f.tick(demoSpecialist(), "a".repeat(64))).research?.state,
      "unavailable",
    );
    assert.equal(report(book).allowance?.used, 0);
    const id = status(book, f.now)!.trials[0].id;
    assert.equal(
      (await f.tick(demoSpecialist(), id)).research?.state,
      "completed",
    );
    const original = f.rows[0].id;
    f.sql(
      "UPDATE campaigns SET plan=json_set(plan,'$.candidate.name','Replacement')",
    );
    assert.equal(
      readPackets(book, f.file, original, f.now).state,
      "unavailable",
    );
    assert.equal((await f.tick()).research?.state, "unavailable");
    assert.equal(report(book).allowance?.used, 3);
  } finally {
    book.close();
  }
});

test("a new source hold during Eve cancels the result and a different company can still finish", async () => {
  const f = fixture();
  let count = 0;
  const reply = mockModel(() => {
    count++;
    f.rows[0].evidence.hold.status = "blocked";
    f.save();
    return "This response must not be retained.";
  });
  assert.equal((await f.tick(reply)).research?.state, "interrupted");
  assert.equal(count, 1);
  assert.equal((await f.tick()).research?.state, "completed");
  const book = f.open();
  try {
    assert.equal(
      readPackets(book, f.file, f.rows[0].id, f.now).state,
      "unavailable",
    );
    assert.equal(
      readPackets(book, f.file, f.rows[1].id, f.now).state,
      "manual review",
    );
    assert.equal(report(book).rounds[0].research?.interrupted, 1);
    const { id } = status(book, f.now)!.trials[0];
    const companyId = f.rows[1].id;
    f.record([
      {
        campaign: id,
        receipts: [
          {
            id: "seen",
            companyId,
            arm: assignArm(id, companyId),
            at: f.now.toISOString(),
            kind: "contacted",
          },
        ],
      },
    ]);
    assert.equal(
      readPackets(book, f.file, companyId, f.now).state,
      "unavailable",
    );
    await runFiles(book, f.file, { now: f.now });
    assert.equal(
      readPackets(book, f.file, companyId, f.now).state,
      "unavailable",
    );
    assert.equal(report(book).rounds[0].research?.available, 0);
  } finally {
    book.close();
  }
});

test("a second worker cannot double-dispatch and pause can fence an in-flight session", async () => {
  const f = fixture();
  const other = f.open();
  const start = Promise.withResolvers<void>();
  const end = Promise.withResolvers<void>();
  const task = f.tick(
    mockModel(async () => {
      start.resolve();
      await end.promise;
      return "Result after pause";
    }),
  );
  try {
    await start.promise;
    assert.equal(report(other).rounds[0].research?.running, 1);
    assert.equal((await f.tick()).research?.state, "busy");
    pauseMission(other, true);
    assert.equal((await f.tick()).phase, "paused");
    end.resolve();
    assert.equal((await task).research?.state, "interrupted");
    assert.equal(report(other).allowance?.used, 3);
    pauseMission(other, false);
    assert.equal((await f.tick()).research?.state, "completed");
    assert.equal(
      readPackets(other, f.file, f.rows[0].id, f.now).state,
      "unavailable",
    );
    assert.equal(
      readPackets(other, f.file, f.rows[1].id, f.now).state,
      "manual review",
    );
  } finally {
    end.resolve();
    other.close();
    await task;
  }
});

test("a changed owner, removed row or expired evidence cannot expose or rerun a saved packet", async () => {
  const f = fixture();
  await f.tick();
  const book = f.open();
  try {
    const [a, b, c] = f.rows;
    a.owner = "Different example owner";
    f.rows.splice(1, 1);
    f.save();
    assert.equal((await f.tick()).research?.state, "completed");
    assert.equal(readPackets(book, f.file, a.id, f.now).state, "unavailable");
    assert.equal(readPackets(book, f.file, b.id, f.now).state, "unavailable");
    assert.equal(readPackets(book, f.file, c.id, f.now).state, "manual review");
    const campaign = status(book, f.now)!.trials[0].id;
    const assigned = book.inspect(campaign, book.snapshot(campaign));
    assert.equal(assigned[0].draft, undefined);
    assert.equal(assigned[1].draft, undefined);
    assert.equal(report(book).rounds[0].available, 158);
    f.now.setUTCDate(6);
    assert.equal(readPackets(book, f.file, c.id, f.now).state, "unavailable");
    assert.equal((await f.tick()).phase, "source expired");
    assert.equal(report(book).rounds[0].research?.available, 0);
  } finally {
    book.close();
  }
});

test("a lost lease quarantines its result, charges the reservation and never automatically repeats it", async () => {
  const f = fixture();
  const worker = mockModel(() => {
    f.sql("UPDATE research SET expires=0 WHERE state='running'");
    return "Lost result";
  });
  assert.equal((await f.tick(worker)).research?.state, "interrupted");
  assert.equal((await f.tick()).research?.state, "completed");
  const book = f.open();
  try {
    const summary = report(book);
    assert.equal(summary.allowance?.used, 6);
    assert.equal(summary.rounds[0].research?.interrupted, 1);
    const ready = readPackets(book, f.file, undefined, f.now).ready;
    assert.deepEqual(
      ready?.map((r) => r.companyId),
      [f.rows[1].id],
    );
  } finally {
    book.close();
  }
});

test("three failed chains stop further attempts for the day and no private notes escape", async () => {
  const f = fixture();
  for (let i = 0; i < 3; i++) {
    const model = mockModel(() => " ".repeat(50));
    assert.equal((await f.tick(model)).research?.state, "failed");
  }
  assert.equal((await f.tick()).research?.state, "investigate");
  const book = f.open();
  try {
    const summary = report(book);
    assert.equal(summary.rounds[0].research?.failed, 3);
    assert.equal(summary.allowance?.used, 9);
    assert.equal(readPackets(book, f.file, undefined, f.now).ready?.length, 0);
    f.now.setUTCDate(3);
    assert.equal((await f.tick()).research?.state, "completed");
    assert.equal(
      readPackets(book, f.file, f.rows[3].id, f.now).state,
      "manual review",
    );
  } finally {
    book.close();
  }
});

test(
  "shutdown fences a stalled specialist before its provider returns",
  { timeout: 10000 },
  async () => {
    const f = fixture();
    const book = f.open();
    const controller = new AbortController();
    const start = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const model = mockModel(async () => {
      start.resolve();
      await release.promise;
      return "Late answer";
    });
    const task = supervise(
      book,
      f.file,
      f.host(model),
      controller.signal,
      () => {},
      10,
    );
    try {
      await start.promise;
      controller.abort();
      await task;
      const log = report(book);
      assert.equal(log.rounds[0].research?.interrupted, 1);
      assert.equal(log.rounds[0].research?.running, 0);
      assert.equal(log.allowance?.used, 3);
    } finally {
      controller.abort();
      release.resolve();
      await task;
      book.close();
    }
  },
);

test("an unaffordable company does not block a shorter approved route", async () => {
  const f = fixture({ daily: 2, total: 10 });
  const book = f.open();
  try {
    const draft = demoProposal().graph;
    draft.nodes = draft.nodes.filter(
      (n) => n.kind !== "agent" || n.id === "read_role",
    );
    const agent = draft.nodes.find((n) => n.kind === "agent")!;
    agent.next = "note";
    const { revision } = compile(draft);
    const author = mockModel(({ toolResults }) => {
      if (!toolResults.length) return { toolCalls: [{ name: "read_context" }] };
      if (toolResults.length === 1)
        return {
          toolCalls: [
            {
              name: "compare_graph",
              input: {
                workflow: JSON.stringify(draft),
                hypothesis: "Test a single specialist research path.",
              },
            },
          ],
        };
      if (toolResults.length === 2)
        return {
          toolCalls: [
            {
              name: "select_revision",
              input: { revision },
            },
          ],
        };
      return "Registered.";
    });
    const result = await runFiles(book, f.file, { ...f.host(), model: author });
    assert.equal(result.research?.state, "completed");
    assert.equal((await f.tick()).research?.state, "completed");
    assert.equal((await f.tick()).research?.state, "daily limit");
    const index = readPackets(book, f.file, undefined, f.now);
    assert.deepEqual(
      index.ready?.map((p) => p.arm),
      ["B", "B"],
    );
    assert.equal(report(book).allowance?.used, 2);
    assert.ok(
      f.rows
        .slice(0, 3)
        .some((row) => assignArm(index.campaign!, row.id) === "A"),
    );
  } finally {
    book.close();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Book } from "./book";
import { demoAuthor, demoSpecialist } from "./demo";
import {
  boardFixture,
  saveExample,
  sampleTime,
  posting,
  discoveryDrill,
} from "./discovery-drill";
import { discover, parseSnapshots, discoverySchema } from "./discovery";
import { collect, registry } from "./discovery-host";
import { report } from "./mission-report";
import { status, pauseMission } from "./mission";
import { runFiles, readPackets, readLeads, supervise } from "./supervise";

const date = (h = 0) => new Date(Date.parse(sampleTime) + h * 3600000);
function lab(n = 160, vary = false) {
  const f = boardFixture(n, vary);
  const root = mkdtempSync(join(tmpdir(), "studio-board-test-"));
  const path = join(root, "mission.json");
  const save = () => saveExample(root, f);
  save();
  writeFileSync(join(root, "observations.json"), "[]");
  const open = () => new Book(f.config.workspace, root);
  const cycle = async (h = 0, host: Parameters<typeof runFiles>[2] = {}) => {
    const book = open();
    try {
      return await runFiles(book, path, { now: date(h), ...host });
    } finally {
      book.close();
    }
  };
  const read = (h = 0) => {
    const book = open();
    try {
      return report(book);
    } finally {
      book.close();
    }
  };
  const config = f.config.discovery!;
  const preview = (h = 0) =>
    discover({
      config,
      samples: parseSnapshots(config, f.snapshots),
      evidence: f.evidence,
      now: date(h),
      maxAgeHours: 72,
      guard: (c) => c,
    });
  return { f, root, path, save, open, cycle, read, config, preview };
}

test("actual provider shapes become one company per matching employer and one stop per company", async () => {
  const summary = await discoveryDrill();
  assert.deepEqual(
    summary,
    (await import("../../app/agents/example-boards.json")).default,
  );
  const d = summary.discovery!;
  assert.deepEqual(
    [d.boards, d.healthy, d.failed, d.duplicates, d.ignored],
    [1200, 1125, 75, 75, 75],
  );
  assert.deepEqual(
    [
      d.postings,
      d.matching,
      d.companies,
      d.matched,
      d.unavailable,
      d.empty,
      d.unmatched,
    ],
    [2175, 1050, 1200, 975, 75, 75, 75],
  );
  assert.deepEqual(
    [d.eligible, d.held, d.research, d.excluded],
    [225, 225, 450, 75],
  );
  assert.equal(d.reasons.proof, 75);
  assert.equal(summary.rounds[0].intake.review, 225);
  assert.equal(summary.rounds[0].research?.completed, 1);
  assert.equal(summary.rounds[0].research?.available, 1);
  assert.equal(summary.rounds[0].research?.pending, 224);
  assert.doesNotMatch(
    JSON.stringify(summary),
    /firm-|example\.invalid|Example Manager|Sample Systems|production software/,
  );
});

test("one role cannot borrow another role's manager, geography, route or coding evidence", () => {
  const { f, config, preview } = lab(1);
  const sentinel = f.evidence.accounts[0].reviews![0];
  const board = f.snapshots.boards[0];
  const jobs = board.data.jobs;
  jobs.push(posting(board, 304, "Senior deployment engineer"));
  assert.equal(preview().summary.eligible, 1);
  jobs.reverse();
  assert.equal(preview().records[0].selected, sentinel.posting);
  jobs.splice(1);
  const changed = preview().records[0];
  assert.notEqual(changed.selected, sentinel.posting);
  assert.equal(changed.row.owner, undefined);
  assert.equal(changed.reason, "code");
  sentinel.posting = changed.selected!;
  sentinel.customerCodeQuote = "Words missing from this employer's posting.";
  assert.equal(preview().records[0].reason, "code");
  assert.throws(() =>
    discoverySchema.parse({
      ...config,
      targets: [
        config.targets[0],
        { ...config.targets[0], company: "Elsewhere", id: "second" },
      ],
    }),
  );
});

test("a title or single owner citation cannot authorize research or a generic route", () => {
  const { f, preview } = lab(6);
  const [one, two, three, four, five, six] = f.evidence.accounts;
  one.reviews![0].proof![1].publisher = "EMPLOYER";
  two.reviews![0].proof![1].source = two.reviews![0].proof![0].source + "?copy";
  three.reviews![0].route!.recipient = "A different person";
  four.reviews![0].route!.direct = false;
  five.reviews![0].conflict = "unresolved";
  six.reviews![0].proof![0].at = date(1).toISOString();
  assert.deepEqual(
    preview().records.map((v) => v.reason),
    ["proof", "proof", "route", "generic", "conflict", "proof"],
  );
  f.evidence.accounts = [];
  const r = preview();
  assert.equal(r.summary.eligible, 0);
  assert.equal(r.summary.held, 6);
  assert.ok(r.records.every((a) => !a.row.owner));
});

test("multi-board duplicates count once and one broken board isolates only that employer", () => {
  const { f, config, preview } = lab(2);
  const second = { provider: "ashby" as const, board: "sibling" };
  config.targets[0].boards.push(second);
  f.snapshots.boards.push({
    ...second,
    at: sampleTime,
    data: { jobs: [posting(second, 601)] },
  });
  const result = preview();
  assert.equal(result.summary.matching, 3);
  assert.equal(result.summary.eligible, 2);
  assert.equal(result.records[0].roles.length, 2);
  f.snapshots.boards[2].data.jobs = [{ error: true }];
  assert.equal(preview().summary.unavailable, 1);
  assert.equal(preview().summary.eligible, 1);
  f.snapshots.boards[2].data.jobs = [];
  f.snapshots.boards[2].at = date(5).toISOString();
  assert.equal(preview().summary.stale, 1);
  f.snapshots.boards.pop();
  assert.equal(preview().summary.missing, 1);
});

test("rechecking the same posting retains the packet, changes and outages withhold it, opt-outs survive recovery", async () => {
  const { f, open, cycle, save, path } = lab();
  const original = f.snapshots.boards[0];
  const fresh = original.data.jobs;
  const first = await cycle(0, {
    model: demoAuthor(),
    specialists: { scope: "mission", model: demoSpecialist() },
  });
  assert.equal(first.research?.state, "completed");
  const id = "firm-0";
  const book = open();
  try {
    const packet = (hour: number) =>
      readPackets(book, path, id, date(hour)).state;
    const campaign = status(book, date())!.trials[0].id;
    const available = () =>
      !!book.inspect(campaign, book.snapshot(campaign))[0].draft;
    assert.equal(packet(0), "manual review");
    original.at = date(1).toISOString();
    save();
    await cycle(1);
    assert.equal(packet(1), "manual review");
    original.data.jobs = [{ missing: true }];
    save();
    await cycle(2);
    assert.equal(packet(2), "unavailable");
    assert.equal(available(), false);
    original.data.jobs = fresh;
    save();
    await cycle(3);
    assert.equal(packet(3), "manual review");
    original.data.jobs = [
      posting(original, 101, "New forward deployed engineer"),
    ];
    save();
    await cycle(4);
    assert.equal(available(), false);
    const info = readLeads(book, path, id, date(4));
    assert.ok("roles" in info && info.roles?.length === 1);
    assert.equal(info.history?.length, 4);
    original.data.jobs = fresh;
    save();
    await cycle(5);
    assert.equal(available(), true);
    f.evidence.accounts[0].suppression!.status = "blocked";
    writeFileSync(
      join(path, "..", "hiring-evidence.json"),
      JSON.stringify(f.evidence),
    );
    writeFileSync(
      join(path, "..", "board-snapshots.json"),
      JSON.stringify({ format: "studio.boards/v1", boards: [] }),
    );
    assert.equal((await cycle(6)).phase, "source blocked");
    f.evidence.accounts[0].suppression!.status = "clear";
    save();
    await cycle(7);
    assert.equal(available(), false);
    assert.equal(packet(7), "unavailable");
    assert.equal(report(book).discovery?.reasons.hold, 1);
  } finally {
    book.close();
  }
});

test("an unavailable source cannot leave a stale template visible without specialist sessions", async () => {
  const { f, open, cycle, save, path } = lab();
  delete f.config.specialistSessions;
  save();
  await cycle(0, { model: demoAuthor() });
  const book = open();
  try {
    assert.equal(report(book).rounds[0].available, 160);
    f.snapshots.boards[0].data.jobs = [];
    save();
    await cycle(1);
    assert.equal(report(book).rounds[0].available, 159);
    writeFileSync(join(path, "..", "board-snapshots.json"), "{");
    assert.equal((await cycle(2)).phase, "source blocked");
    assert.equal(report(book).rounds[0].available, 0);
    save();
    await cycle(3);
    assert.equal(report(book).rounds[0].available, 159);
  } finally {
    book.close();
  }
});

function network(n = 4, daily = 3, total = 4) {
  const kit = lab(n);
  kit.config.input = { mode: "public", refreshHours: 3, daily, total };
  kit.save();
  const seen: string[] = [];
  const capture: typeof fetch = async (url) => {
    const key = String(url).match(/fictional-\d+/)![0];
    seen.push(key);
    const value = kit.f.snapshots.boards.find((v) => v.board === key)!;
    return Response.json(value.data);
  };
  return {
    ...kit,
    seen,
    grant: {
      request: capture,
      fingerprint: registry(kit.f.config).fingerprint,
    },
  };
}
test("board reads need their own pinned grant and keep daily and total caps after restart", async () => {
  const { cycle, read, seen, grant, config, save } = network();
  assert.equal((await cycle()).phase, "source blocked");
  assert.equal(read().discovery?.missing, 4);
  await assert.rejects(
    cycle(0, { boards: { ...grant, fingerprint: "a".repeat(64) } }),
    /approval/,
  );
  assert.equal(seen.length, 0);
  assert.equal((await cycle(0, { boards: grant })).acquisition?.attempted, 3);
  assert.equal(read().discovery?.eligible, 3);
  assert.equal((await cycle(4, { boards: grant })).acquisition?.attempted, 0);
  assert.equal((await cycle(24, { boards: grant })).acquisition?.attempted, 1);
  assert.equal((await cycle(48, { boards: grant })).acquisition?.attempted, 0);
  assert.equal(new Set(seen).size, 4);
  config.targets[0].boards[0].board = "replacement";
  save();
  await assert.rejects(cycle(48, { boards: grant }), /approval/);
  assert.equal(seen.length, 4);
});
test("an in-flight read cannot be claimed twice, failed refresh clears previous evidence and pause blocks acquisition", async () => {
  const { f, cycle, seen, grant, open, read } = network(1, 6, 6);
  const book = open();
  const ready = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  const pending = collect(
    book,
    f.config,
    {
      ...grant,
      request: async (url, init) => {
        ready.resolve();
        await release.promise;
        return grant.request(url, init);
      },
    },
    { current: () => true, now: date() },
  );
  try {
    await ready.promise;
    assert.equal((await cycle(0, { boards: grant })).acquisition?.attempted, 0);
    release.resolve();
    await pending;
    assert.equal((await cycle(1, { boards: grant })).acquisition?.attempted, 0);
    assert.equal(read().discovery?.eligible, 1);
    assert.equal(seen.length, 1);
    const fail = {
      ...grant,
      request: async () => new Response("unavailable", { status: 503 }),
    };
    const res = await cycle(3, { boards: fail });
    assert.equal(res.acquisition?.failed, 1);
    assert.equal(res.phase, "source blocked");
    assert.equal(read().discovery?.eligible, 0);
    assert.equal(read().discovery?.failed, 1);
    pauseMission(book, true);
    assert.equal((await cycle(7, { boards: grant })).acquisition?.attempted, 0);
    pauseMission(book, false);
    assert.equal((await cycle(8, { boards: grant })).acquisition?.attempted, 1);
    assert.equal(read().discovery?.eligible, 1);
  } finally {
    release.resolve();
    await pending;
    book.close();
  }
});
test(
  "the standing supervisor continues a bounded acquisition batch before waiting",
  { timeout: 15000 },
  async () => {
    const { open, grant, path, seen } = network(5, 10, 15);
    const book = open();
    const controller = new AbortController();
    const results: number[] = [];
    const halt = setTimeout(() => controller.abort(), 8000);
    try {
      await supervise(
        book,
        path,
        { boards: grant, now: date() },
        controller.signal,
        (r) => {
          const result = r as { acquisition?: { attempted: number } };
          results.push(result.acquisition?.attempted ?? -1);
          if (results.length >= 2) controller.abort();
        },
        10,
      );
      assert.deepEqual(results, [3, 2]);
      assert.equal(seen.length, 5);
      assert.equal(report(book).discovery?.eligible, 5);
    } finally {
      clearTimeout(halt);
      controller.abort();
      book.close();
    }
  },
);

test("a fresh reading beyond the first expiry revalidates the same posting and routes new work with refreshed evidence", async () => {
  const { f, open, cycle, save, path } = lab();
  const host = {
    model: demoAuthor(),
    specialists: { scope: "mission", model: demoSpecialist() },
  };
  const day4 = date(73);
  assert.equal((await cycle(0, host)).research?.state, "completed");
  const book = open();
  try {
    const first = readPackets(book, path, "firm-0", date());
    assert.equal(first.state, "manual review");
    assert.equal((await cycle(73)).phase, "source blocked");
    assert.equal(readPackets(book, path, "firm-0", day4).state, "unavailable");
    const advance = <T>(value: T): T =>
      JSON.parse(
        JSON.stringify(value).replaceAll(sampleTime, day4.toISOString()),
      );
    f.snapshots = advance(f.snapshots);
    f.evidence = advance(f.evidence);
    save();
    assert.equal((await cycle(73, host)).research?.state, "completed");
    assert.equal(
      readPackets(book, path, "firm-0", day4).state,
      "manual review",
    );
    const next = readPackets(book, path, "firm-1", day4);
    assert.ok("notes" in next);
    assert.ok(next.notes[0].value.includes(day4.toISOString()));
    assert.equal(report(book).rounds[0].research?.available, 2);
    const previous = f.evidence.accounts[0].reviews![0];
    previous.route!.kind = "email";
    save();
    await cycle(74);
    assert.equal(
      readPackets(book, path, "firm-0", date(74)).state,
      "unavailable",
    );
    assert.equal(report(book).rounds[0].research?.available, 1);
  } finally {
    book.close();
  }
});

test("invalid per-board timestamps stay isolated and opt-outs are retained during a total file outage", async () => {
  const { f, open, cycle, save, root, read } = lab(3);
  f.snapshots.boards[0].at = "yesterday";
  save();
  await cycle();
  assert.equal(read().discovery?.failed, 1);
  assert.equal(read().discovery?.eligible, 2);
  f.evidence.accounts[1].suppression!.status = "blocked";
  save();
  writeFileSync(join(root, "board-snapshots.json"), "{");
  assert.equal((await cycle(1)).phase, "source blocked");
  f.evidence.accounts[1].suppression!.status = "clear";
  save();
  await cycle(2);
  assert.equal(read().discovery?.reasons.hold, 1);
});

test("controllers cannot start paid work from a partially refreshed public registry", async () => {
  const kit = network(160, 300, 400);
  const first = await kit.cycle(0, { boards: kit.grant, model: demoAuthor() });
  assert.equal(first.refreshing, true);
  assert.equal(kit.read().sessions, 0);
  const book = kit.open();
  const policy = kit.config.input;
  assert.equal(policy.mode, "public");
  // Keep just the final employer outstanding. Either cohort would otherwise
  // be large enough to start the first experiment.
  const all = [...parseSnapshots(kit.config, kit.f.snapshots)];
  for (const [key, sample] of all.slice(3, -1)) {
    assert.ok("read" in sample);
    const token = book.boards.reserve(
      kit.grant.fingerprint,
      key,
      date().toISOString(),
      policy,
    );
    assert.ok(token);
    assert.ok(
      book.boards.settle(key, token, {
        read: sample.read,
        postings: sample.read.jobs.length,
      }),
    );
  }
  const entered = Promise.withResolvers<void>(),
    resume = Promise.withResolvers<void>();
  const worker = collect(
    book,
    kit.f.config,
    {
      ...kit.grant,
      request: async (url, init) => {
        entered.resolve();
        await resume.promise;
        return kit.grant.request(url, init);
      },
    },
    { now: date(), current: () => true },
  );
  try {
    await entered.promise;
    const waiting = await kit.cycle(0, {
      model: demoAuthor(),
      specialists: { scope: "mission", model: demoSpecialist() },
    });
    assert.equal(waiting.phase, "ready");
    assert.equal(kit.read().discovery?.eligible, 159);
    assert.equal(kit.read().sessions, 0);
    assert.equal(waiting.refreshing, true);
    assert.equal(waiting.research, undefined);
  } finally {
    resume.resolve();
    await worker;
    book.close();
  }
  assert.equal(
    (await kit.cycle(0, { model: demoAuthor() })).phase,
    "observing",
  );
  assert.equal(kit.read().discovery?.eligible, 160);
  assert.equal(kit.read().sessions, 1);
});

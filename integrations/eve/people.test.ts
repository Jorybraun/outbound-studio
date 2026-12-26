import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  roleDecisionsSchema,
  roleSheetSchema,
  type RoleSheet,
  type RoleDecisions,
} from "../../app/agents/people";
import { demoAuthor, demoSpecialist } from "./demo";
import {
  boardFixture,
  roleQuote,
  sampleTime,
  posting,
} from "./discovery-drill";
import { applyRoles, reviewRoles } from "./people-review";
import {
  atHour,
  peopleDrill,
  exampleChoices,
  examplePeople,
  peopleFixture,
  openedExperiment,
} from "./people-drill";
import { runFiles, readPackets, readLeads, supervise } from "./supervise";
import { report } from "./mission-report";
import { status, pauseMission } from "./mission";

const now = atHour();
function approve(sheet: RoleSheet): RoleDecisions {
  return {
    format: "studio.role-decisions/v1",
    mode: sheet.mode,
    mission: sheet.mission,
    items: sheet.items.map(({ seal, suggestion }) => ({
      seal,
      decision: "approve",
      quote: suggestion!,
    })),
  };
}

test("the People example is the actual private sheet and the work log contains totals only", async () => {
  const { sheet, saved, activity } = await peopleDrill();
  assert.deepEqual(
    sheet,
    JSON.parse(
      readFileSync(
        join(process.cwd(), "../../app/agents/example-people.json"),
        "utf8",
      ),
    ),
  );
  assert.deepEqual(
    sheet.items.map((i) => i.owner),
    ["Morgan Vale", "Sam Rowan", "Cameron Holt", "Jordan Ellis"],
  );
  assert.ok(
    sheet.items.every(
      (i) => i.suggestion === roleQuote && i.description.includes(i.suggestion),
    ),
  );
  assert.equal(saved.approved, 1);
  assert.equal(saved.declined, 1);
  assert.deepEqual(activity.discovery?.people, {
    checked: 9,
    ready: 2,
    approved: 1,
    declined: 1,
    missing: 1,
    ambiguous: 1,
    expired: 1,
    unproven: 1,
    restricted: 1,
  });
  assert.equal(activity.discovery?.eligible, 1);
  assert.equal(
    activity.work.find((e) => e.action === "roles reviewed")?.count,
    2,
  );
  assert.equal(activity.sessions, 0);
  assert.doesNotMatch(
    JSON.stringify(activity),
    /example.invalid|Morgan Vale|Sample Systems|deployment software|firm-|"seal"|owner-0|recipient|DRAFT/,
  );
  assert.throws(() =>
    roleSheetSchema.parse({
      ...sheet,
      items: [sheet.items[0], sheet.items[0]],
    }),
  );
  const bad = structuredClone(sheet);
  bad.items[0].route.at = atHour(1).toISOString();
  assert.throws(() => roleSheetSchema.parse(bad));
});

test("a private batch checks the mission, lease, verbatim evidence and every decision before committing once", async () => {
  const s = peopleFixture(4),
    b = s.open();
  try {
    const sheet = () => reviewRoles(b, s.file, now);
    assert.throws(sheet, /successful check/);
    await runFiles(b, s.file, { now });
    const file = exampleChoices(sheet());
    const apply = (form: unknown) => applyRoles(b, s.file, form, now);
    assert.match(status(b, now)!.priorities.join(" "), /4 hiring matches/);
    const [yes, no] = file.items;
    assert.throws(
      () => apply({ ...file, mode: "example" }),
      /Example decisions/,
    );
    assert.throws(
      () => apply({ ...file, mission: "a".repeat(64) }),
      /another mission/,
    );
    for (const bad of [
      yes,
      { ...no, quote: roleQuote },
      { ...yes, quote: undefined },
    ]) {
      assert.throws(() =>
        roleDecisionsSchema.parse({ ...file, items: [yes, bad] }),
      );
    }
    assert.throws(() =>
      apply({
        ...file,
        items: [
          yes,
          {
            ...no,
            decision: "approve",
            quote: "This is definitely not in the actual job posting.",
          },
        ],
      }),
    );
    assert.throws(() =>
      apply({ ...file, items: [yes, { ...no, seal: "0".repeat(64) }] }),
    );
    const lease = b.acquire()!;
    try {
      assert.throws(() => apply(file), /operator is checking/);
    } finally {
      b.release(lease);
    }
    pauseMission(b, true);
    assert.throws(() => apply(file), /successful check/);
    assert.throws(sheet, /successful check/);
    pauseMission(b, false);
    await runFiles(b, s.file, { now });
    assert.equal(b.people.revision(), 0);
    assert.equal(apply(file).approved, 1);
    assert.equal(apply(file).duplicates, 2);
    assert.throws(() =>
      apply({ ...file, items: [{ seal: yes.seal, decision: "decline" }] }),
    );
    assert.throws(sheet, /Inputs changed/);
    await runFiles(b, s.file, { now });
    assert.equal(sheet().items.length, 2);
    assert.equal(
      b.history(100).filter((e) => e.action === "roles reviewed").length,
      1,
    );
    const lead = readLeads(b, s.file, "firm-0", now);
    assert.ok("row" in lead && lead.row.owner === "Morgan Vale");
    assert.equal(lead.directory?.personId, "owner-0");
    assert.equal(lead.row.evidence.proof.status, "verified");
    assert.equal(lead.row.evidence.route.status, "verified");
    assert.doesNotMatch(
      JSON.stringify(
        b.history(100).filter((e) => e.action === "roles reviewed"),
      ),
      /Morgan|firm-|owner-0|seal|customers/,
    );
  } finally {
    b.close();
  }
});

test("manual evidence, identical publishers, held accounts and wrong recipients cannot be bypassed through the directory", async () => {
  const s = peopleFixture(9),
    b = s.open();
  try {
    const p = s.data.people;
    p[0].proof[1].source = "https://www.team.example.invalid/work";
    p[1].proof[1].publisher = "EMPLOYER";
    p[2].route!.recipient = "Another person";
    p[3].team = "Deployment+";
    p[4].responsibility = "withdrawn";
    const explicit = boardFixture(6).evidence.accounts[5].reviews!;
    explicit[0].conflict = "unresolved";
    s.f.evidence.accounts[5].reviews = explicit;
    s.f.evidence.accounts[6].suppression!.status = "blocked";
    s.f.evidence.accounts[7].supplier!.status = "blocked";
    s.sync();
    await runFiles(b, s.file, { now });
    const sheet = reviewRoles(b, s.file, now);
    assert.deepEqual(
      sheet.items.map((i) => i.company),
      ["Sample Systems 8"],
    );
    assert.deepEqual(report(b).discovery?.people, {
      checked: 6,
      ready: 1,
      declined: 0,
      approved: 0,
      restricted: 2,
      unproven: 2,
      missing: 1,
      ambiguous: 0,
      expired: 0,
    });
    s.f.evidence.accounts[6].suppression!.status = "clear";
    s.sync();
    await runFiles(b, s.file, { now });
    assert.deepEqual(reviewRoles(b, s.file, now), sheet);
    s.save("people", { ...s.data, people: [...p, p[8]] });
    assert.equal((await runFiles(b, s.file, { now })).phase, "source blocked");
    assert.throws(() => applyRoles(b, s.file, approve(sheet), now));
    s.save("people", null);
    assert.equal((await runFiles(b, s.file, { now })).phase, "source blocked");
    assert.equal(b.people.revision(), 0);
    s.sync();
    await runFiles(b, s.file, { now });
    assert.deepEqual(reviewRoles(b, s.file, now), sheet);
  } finally {
    b.close();
  }
});

test("a changed posting, a different person or a withdrawn route invalidates a pending batch and a decline survives a refresh", async () => {
  const s = peopleFixture(4),
    b = s.open();
  try {
    await runFiles(b, s.file, { now });
    const sheet = reviewRoles(b, s.file, now);
    const first = approve(sheet);
    const board = s.f.snapshots.boards[1];
    board.data.jobs = [posting(board, 101, "Senior forward deployed engineer")];
    const replacement = s.data.people[2];
    replacement.name = replacement.route!.recipient = "New leader";
    s.data.people[3].route!.permitted = false;
    s.sync();
    assert.throws(() => applyRoles(b, s.file, first, now), /Inputs changed/);
    await runFiles(b, s.file, { now });
    for (const choice of first.items.slice(1)) {
      assert.throws(() =>
        applyRoles(
          b,
          s.file,
          { ...first, items: [first.items[0], choice] },
          now,
        ),
      );
      assert.equal(b.people.revision(), 0);
    }
    const next = reviewRoles(b, s.file, now);
    assert.equal(next.items.length, 3);
    assert.equal(next.items[1].title, "Senior forward deployed engineer");
    assert.equal(next.items[2].owner, "New leader");
    applyRoles(b, s.file, exampleChoices(next), now);
    s.data.people[1].checkedAt = atHour(1).toISOString();
    s.sync();
    await runFiles(b, s.file, { now: atHour(1) });
    assert.equal(report(b).discovery?.people?.declined, 1);
  } finally {
    b.close();
  }
});

test("expiring a selected citation requires fresh review even when another valid reference remains", async () => {
  const s = peopleFixture(2),
    b = s.open();
  try {
    const [a, z] = s.data.people;
    a.proof[0].at = atHour(-71.75).toISOString();
    a.proof.push({
      publisher: "third",
      source: "https://third.example.invalid/0",
      at: sampleTime,
    });
    z.route!.at = atHour(-71.75).toISOString();
    s.sync();
    const initial = await runFiles(b, s.file, { now });
    assert.equal(initial.nextAt, atHour(0.25).toISOString());
    const sheet = reviewRoles(b, s.file, now),
      choices = approve(sheet);
    assert.throws(() => applyRoles(b, s.file, choices, atHour(0.25)));
    assert.equal(b.people.revision(), 0);
    applyRoles(b, s.file, choices, now);
    await runFiles(b, s.file, { now });
    assert.equal(report(b).discovery?.eligible, 2);
    const later = atHour(0.25);
    await runFiles(b, s.file, { now: later });
    const summary = report(b).discovery!;
    assert.equal(summary.eligible, 0);
    assert.equal(summary.people?.ready, 1);
    assert.equal(summary.people?.expired, 1);
    const fresh = reviewRoles(b, s.file, later);
    assert.notEqual(fresh.items[0].seal, sheet.items[0].seal);
    assert.equal(fresh.items[0].proof[1].publisher, "third");
  } finally {
    b.close();
  }
});

test("an operator can review a large queue in batches without granting model access", async () => {
  const s = peopleFixture(1200),
    b = s.open();
  try {
    await runFiles(b, s.file, { now });
    const first = reviewRoles(b, s.file, now);
    assert.equal(first.items.length, 100);
    assert.equal(report(b).discovery?.people?.ready, 1200);
    applyRoles(b, s.file, approve(first), now);
    await runFiles(b, s.file, { now });
    const next = reviewRoles(b, s.file, now);
    assert.equal(next.items.length, 100);
    assert.equal(next.items[0].company, "Sample Systems 100");
    assert.equal(report(b).discovery?.eligible, 100);
    assert.equal(report(b).sessions, 0);
    assert.equal(report(b).rounds.length, 0);
  } finally {
    b.close();
  }
});

test("reviewed hiring owners survive a restart and withdrawing route permission immediately withholds the exact Eve draft", async () => {
  const s = await openedExperiment(),
    b = s.open();
  try {
    const packets = () => readPackets(b, s.file, "firm-0", now);
    const first = packets();
    assert.ok("notes" in first && first.draft && first.notes.length === 3);
    assert.equal(first.state, "manual review");
    assert.match(JSON.stringify(first.draft), /Morgan/);
    const research = () => report(b).rounds[0].research!;
    assert.equal(research().available, 1);
    s.data.people[0].route!.permitted = false;
    s.sync();
    assert.equal(packets().state, "unavailable");
    await runFiles(b, s.file, { now });
    assert.equal(packets().state, "unavailable");
    assert.equal(research().available, 0);
    assert.equal(report(b).discovery?.people?.restricted, 1);
    const next = await runFiles(b, s.file, {
      now,
      specialists: { scope: "mission", model: demoSpecialist() },
    });
    assert.equal(next.research?.state, "completed");
    assert.equal(readPackets(b, s.file, "firm-1", now).state, "manual review");
    assert.equal(packets().state, "unavailable");
  } finally {
    b.close();
  }
});

test("supervise wakes after a separate operator accepts a batch and rechecks a new hold before more research", async () => {
  const s = peopleFixture(100),
    b = s.open(),
    operator = s.open();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  const frames: string[] = [];
  let error: unknown;
  try {
    await supervise(
      b,
      s.file,
      {
        now,
        model: demoAuthor(),
        specialists: { scope: "mission", model: demoSpecialist() },
      },
      stop.signal,
      () => {
        try {
          const snapshot = report(operator);
          frames.push(snapshot.phase);
          if (frames.length === 1) {
            const form = approve(reviewRoles(operator, s.file, now));
            assert.equal(applyRoles(operator, s.file, form, now).approved, 100);
          } else if (frames.length === 2) {
            assert.equal(snapshot.rounds[0].research?.available, 1);
            assert.equal(
              readPackets(operator, s.file, "firm-0", now).state,
              "manual review",
            );
            s.f.evidence.accounts[0].suppression!.status = "blocked";
            s.sync();
          } else {
            assert.equal(
              readPackets(operator, s.file, "firm-0", now).state,
              "unavailable",
            );
            assert.equal(
              readPackets(operator, s.file, "firm-1", now).state,
              "manual review",
            );
            assert.equal(snapshot.discovery?.eligible, 99);
            stop.abort();
          }
        } catch (e) {
          error = e;
          stop.abort();
        }
      },
      5,
    );
    if (error) throw error;
    assert.deepEqual(frames, ["needs companies", "observing", "observing"]);
  } finally {
    stop.abort();
    clearTimeout(timer);
    operator.close();
    b.close();
  }
});

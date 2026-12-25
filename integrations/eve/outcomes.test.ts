import assert from "node:assert/strict";
import test from "node:test";
import {
  assignArm,
  evaluateOutcomes,
  type Arm,
  type Experiment,
  type Receipt,
} from "./outcomes";

const startedAt = "2026-01-01T00:00:00Z";
const closed = "2026-01-15T00:00:00Z";
const experimentId = "c".repeat(64);

function fixture(
  qualifiedA = 60,
  qualifiedB = 10,
  contactsA = 100,
  contactsB = 100,
  size = 100,
) {
  const e: Experiment = {
    format: "studio.outcomes/v1",
    experimentId,
    revisionA: "a".repeat(64),
    revisionB: "b".repeat(64),
    startedAt,
    windowDays: 14,
    companyIds: [],
    receipts: [],
  };
  const ids: Record<Arm, string[]> = { A: [], B: [] };
  function record(
    companyId: string,
    kind: Receipt["kind"],
    at: string,
    arm = assignArm(experimentId, companyId),
  ) {
    e.receipts.push({
      id: "event-" + e.receipts.length,
      companyId,
      arm,
      kind,
      at,
    });
  }
  for (let i = 0; i < 2000 && e.companyIds.length < 2 * size; i++) {
    const id = "C-" + String(i).padStart(4, "0");
    const arm = assignArm(experimentId, id);
    if (ids[arm].length === size) continue;
    e.companyIds.push(id);
    const n = ids[arm].push(id);
    if (n <= (arm === "A" ? contactsA : contactsB))
      record(id, "contacted", "2026-01-01T09:00:00Z");
    if (n <= (arm === "A" ? qualifiedA : qualifiedB))
      record(id, "qualified", "2026-01-01T09:05:00Z");
  }
  assert.equal(e.companyIds.length, size * 2);
  return { e, ids, record };
}

test("assignment and distinct-company outcomes survive reordering and repeated delivery", () => {
  const { e, ids, record } = fixture();
  const baseline = evaluateOutcomes(e, closed);
  assert.equal(baseline.decision, "A");
  assert.equal(baseline.arms.A.qualified, 60);
  e.companyIds.push(ids.A[0]);
  e.receipts.push({ ...e.receipts[0] });
  record(ids.A[0], "contacted", startedAt);
  record(ids.A[0], "qualified", "2026-01-02T12:00:00Z");
  e.companyIds.reverse();
  e.receipts.reverse();
  assert.deepEqual(evaluateOutcomes(e, closed), { ...baseline, duplicates: 1 });
});

test("same-day outcomes count only after contact and the fixed window closes exclusively", () => {
  const { e, ids, record } = fixture();
  const early = evaluateOutcomes(e, "2026-01-01T09:01:00Z");
  assert.equal(early.future, 70);
  assert.equal(early.arms.A.qualified, 0);
  assert.equal(evaluateOutcomes(e, "2026-01-14T23:59:59Z").decision, "pending");
  record(ids.B[99], "qualified", closed);
  record(ids.A[99], "qualified", "2025-12-31T23:59:59Z");
  const final = evaluateOutcomes(e, closed);
  assert.equal(final.outsideWindow, 2);
  assert.equal(final.arms.B.qualified, 10);
  assert.equal(final.decision, "A");
  record(ids.B[99], "qualified", startedAt);
  const invalid = evaluateOutcomes(e, closed);
  assert.equal(invalid.unmatched, 1);
  assert.equal(invalid.decision, "inconclusive");
});

test("assignment rates outrank selective contact and show coverage for both arms", () => {
  const { e } = fixture(10, 50, 10, 100);
  const { arms, decision } = evaluateOutcomes(e, closed);
  assert.equal(arms.A.contactedRate, 1);
  assert.equal(arms.A.coverage, 0.1);
  assert.equal(arms.A.rate, 0.1);
  assert.equal(arms.B.coverage, 1);
  assert.equal(arms.B.contactedRate, 0.5);
  assert.equal(decision, "B");
});

test("small, unexposed and uncertain cohorts have no winner", () => {
  const empty = evaluateOutcomes(fixture(0, 0, 0, 0).e, closed);
  assert.equal(empty.arms.A.contactedRate, null);
  assert.equal(empty.decision, "inconclusive");
  assert.equal(
    evaluateOutcomes(fixture(5, 0, 5, 5, 5).e, closed).decision,
    "inconclusive",
  );
  assert.equal(
    evaluateOutcomes(fixture(30, 29).e, closed).decision,
    "inconclusive",
  );
});

test("a crossover excludes both exposures while retaining the assignment", () => {
  const { e, ids, record } = fixture();
  record(ids.A[0], "contacted", startedAt, "B");
  const { arms, decision } = evaluateOutcomes(e, closed);
  assert.equal(arms.A.contaminated, 1);
  assert.equal(arms.A.assigned, 100);
  assert.equal(arms.A.contacted, 99);
  assert.equal(arms.A.qualified, 59);
  assert.equal(arms.B.contacted, 100);
  assert.equal(decision, "inconclusive");
});

test("each observed harm can block a result and counts a company only once", () => {
  for (const [kind, field] of [
    ["opt_out", "optOuts"],
    ["wrong_team", "wrongTeam"],
    ["hard_bounce", "hardBounces"],
  ] as const) {
    const { e, ids, record } = fixture();
    record(ids.A[90], kind, "2026-01-02T00:00:00Z");
    record(ids.A[90], kind, "2026-01-03T00:00:00Z");
    const result = evaluateOutcomes(e, closed);
    assert.equal(result.arms.A[field], 1);
    assert.equal(result.decision, "inconclusive");
  }
});

test("invalid formats, simulated draft events, foreign companies and conflicting retries fail closed", () => {
  const { e } = fixture();
  const r = e.receipts[0];
  for (const changes of [
    { format: "studio.outcomes/v2" },
    { revisionA: e.revisionB },
    { windowDays: 0 },
    { receipts: [{ ...r, kind: "drafted" }] },
    { receipts: [{ ...r, companyId: "foreign" }] },
    { receipts: [r, { ...r, kind: "hard_bounce" }] },
  ])
    assert.throws(() => evaluateOutcomes({ ...e, ...changes }, closed));
});

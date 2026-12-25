import { createHash } from "node:crypto";
import { z } from "zod";

const key = z.string().trim().min(1).max(160);
export const receiptSchema = z.strictObject({
  id: key,
  companyId: key,
  arm: z.enum(["A", "B"]),
  kind: z.enum([
    "contacted",
    "qualified",
    "opt_out",
    "wrong_team",
    "hard_bounce",
  ]),
  at: z.iso.datetime(),
});

export const experimentSchema = z
  .strictObject({
    format: z.literal("studio.outcomes/v1"),
    experimentId: key,
    revisionA: key,
    revisionB: key,
    startedAt: z.iso.datetime(),
    windowDays: z.int().min(1).max(365),
    companyIds: z.array(key).min(1),
    receipts: z.array(receiptSchema),
  })
  .refine((e) => e.revisionA !== e.revisionB, "Use two distinct revisions");

export type Receipt = z.infer<typeof receiptSchema>;
export type Experiment = z.infer<typeof experimentSchema>;
export type Arm = Receipt["arm"];

// Freeze the experiment ID and cohort before exposure. Reordering rows or
// appending receipts cannot change a company's original assignment.
export function assignArm(experimentId: string, companyId: string): Arm {
  const pair = JSON.stringify([key.parse(experimentId), key.parse(companyId)]);
  return createHash("sha256").update(pair).digest()[0] < 128 ? "A" : "B";
}

function counts() {
  return {
    assigned: 0,
    contacted: 0,
    qualified: 0,
    contaminated: 0,
    optOuts: 0,
    wrongTeam: 0,
    hardBounces: 0,
  };
}

// 95% Wilson score interval for the assigned-company conversion rate.
function summarize(c: ReturnType<typeof counts>) {
  const n = c.assigned;
  const p = n ? c.qualified / n : 0;
  const z = 1.96;
  const center = n * p + (z * z) / 2;
  const radius = z * Math.sqrt(n * p * (1 - p) + (z * z) / 4);
  return {
    ...c,
    coverage: n ? c.contacted / n : null,
    rate: n ? p : null,
    contactedRate: c.contacted ? c.qualified / c.contacted : null,
    interval95: n
      ? {
          lower: Math.max(0, (center - radius) / (n + z * z)),
          upper: Math.min(1, (center + radius) / (n + z * z)),
        }
      : null,
  };
}

export function evaluateOutcomes(input: unknown, asOf: string) {
  const e = experimentSchema.parse(input);
  const now = Date.parse(z.iso.datetime().parse(asOf));
  const start = Date.parse(e.startedAt);
  const end = start + e.windowDays * 86_400_000;
  const cohort = new Map<string, Receipt[]>();
  for (const id of e.companyIds) cohort.set(id, []);

  const seen = new Map<string, string>();
  let duplicates = 0,
    outsideWindow = 0,
    future = 0,
    unmatched = 0;
  for (const r of e.receipts) {
    const rows = cohort.get(r.companyId);
    if (!rows) throw Error("Receipt company is outside the assigned cohort");
    const fingerprint = JSON.stringify(r);
    if (seen.has(r.id)) {
      if (seen.get(r.id) !== fingerprint) throw Error("Conflicting receipt ID");
      duplicates++;
      continue;
    }
    seen.set(r.id, fingerprint);
    const at = Date.parse(r.at);
    if (at < start || at >= end) outsideWindow++;
    else if (at > now) future++;
    else rows.push(r);
  }

  const totals = { A: counts(), B: counts() };
  for (const [id, rows] of cohort) {
    const arm = assignArm(e.experimentId, id);
    const c = totals[arm];
    c.assigned++;
    // Exclude all evidence from a crossover, never shrink its assignment base.
    if (rows.some((r) => r.arm !== arm)) {
      c.contaminated++;
      continue;
    }
    let first = Infinity;
    for (const r of rows) {
      if (r.kind === "contacted") first = Math.min(first, Date.parse(r.at));
    }
    if (first < Infinity) c.contacted++;
    const outcomes = new Set<Receipt["kind"]>();
    for (const r of rows) {
      if (r.kind === "contacted") continue;
      if (Date.parse(r.at) < first) unmatched++;
      else outcomes.add(r.kind);
    }
    if (outcomes.has("qualified")) c.qualified++;
    if (outcomes.has("opt_out")) c.optOuts++;
    if (outcomes.has("wrong_team")) c.wrongTeam++;
    if (outcomes.has("hard_bounce")) c.hardBounces++;
  }

  const A = summarize(totals.A),
    B = summarize(totals.B);
  const result = (
    decision: Arm | "pending" | "inconclusive",
    reason: string,
  ) => ({
    experimentId: e.experimentId,
    asOf,
    closesAt: new Date(end).toISOString(),
    decision,
    reason,
    arms: { A, B },
    duplicates,
    outsideWindow,
    future,
    unmatched,
  });
  if (now < end)
    return result("pending", "The fixed observation window is open.");
  if (A.contaminated || B.contaminated || unmatched)
    return result(
      "inconclusive",
      "Resolve conflicting arms or missing prior contact evidence.",
    );
  if (A.assigned < 30 || B.assigned < 30 || !A.contacted || !B.contacted)
    return result(
      "inconclusive",
      "Each arm needs 30 assigned companies and recorded contact.",
    );

  const leader =
    A.qualified / A.assigned > B.qualified / B.assigned ? "A" : "B";
  const [best, other] = leader === "A" ? [A, B] : [B, A];
  if (best.interval95!.lower <= other.interval95!.upper)
    return result(
      "inconclusive",
      "The 95% intervals for assigned-company rates overlap.",
    );
  for (const harm of ["optOuts", "wrongTeam", "hardBounces"] as const) {
    if (
      best[harm] / best.contacted > other[harm] / other.contacted ||
      best[harm] / best.assigned > other[harm] / other.assigned
    )
      return result(
        "inconclusive",
        "The leading arm has a higher observed harm rate.",
      );
  }
  return result(
    leader,
    "Assigned-company rates separate with no higher observed harm rates.",
  );
}

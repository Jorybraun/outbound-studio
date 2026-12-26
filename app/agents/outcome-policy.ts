// The operator and the import validator use the same qualification and harm rules.
export type ArmCounts = {
  assigned: number;
  contacted: number;
  qualified: number;
  contaminated: number;
  optOuts: number;
  wrongTeam: number;
  hardBounces: number;
};
export function higherHarm(best: ArmCounts, other: ArmCounts) {
  return (["optOuts", "wrongTeam", "hardBounces"] as const).some(
    (harm) =>
      best[harm] / best.contacted > other[harm] / other.contacted ||
      best[harm] / best.assigned > other[harm] / other.assigned,
  );
}
// 95% Wilson score interval for the assigned-company conversion rate.
export function summarize(c: ArmCounts) {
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

export function decide(a: ArmCounts, b: ArmCounts, unmatched: number) {
  const A = summarize(a),
    B = summarize(b);
  const result = (decision: "A" | "B" | "inconclusive", reason: string) => ({
    decision,
    reason,
  });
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
  if (higherHarm(best, other))
    return result(
      "inconclusive",
      "The leading arm has a higher observed harm rate.",
    );
  return result(
    leader,
    "Assigned-company rates separate with no higher observed harm rates.",
  );
}

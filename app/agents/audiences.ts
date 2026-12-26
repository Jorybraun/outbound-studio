import { z } from "zod";
import { toolIds } from "./contract";
import { type ArmCounts, decide, higherHarm } from "./outcome-policy";

const n = z.int().nonnegative().max(100_000_000);
export const arm = z
  .strictObject({
    assigned: n,
    contacted: n,
    qualified: n,
    optOuts: n,
    wrongTeam: n,
    hardBounces: n,
    contaminated: n,
  })
  .refine(
    (r) =>
      r.assigned >= r.contacted + r.contaminated &&
      r.contacted >=
        Math.max(r.qualified, r.optOuts, r.wrongTeam, r.hardBounces),
  );

export const audienceTools = z
  .array(z.enum(toolIds))
  .min(1)
  .max(toolIds.length)
  .refine((ids) => new Set(ids).size === ids.length);
const group = z.strictObject({ A: arm, B: arm, tools: audienceTools });
const decision = z.enum(["pending", "inconclusive", "A", "B"]);
export const audiencesSchema = z.strictObject({
  focus: group,
  rest: group,
  pooled: decision,
  unmatched: n,
  guard: z.enum(["pending", "coverage", "harm", "reversal", "clear"]),
});
export type Audiences = z.infer<typeof audiencesSchema>;
export const groups = ["focus", "rest"] as const;
export const minimumPerArm = 30;
export const minimumCoverage = 0.8;

// A subgroup may veto carry-forward. It cannot pick a winner. Even a small
// opposite direction means gathering more evidence, never a causal claim.
export function assessAudiences(
  pooled: Audiences["pooled"],
  byGroup: Pick<Audiences, "focus" | "rest">,
): Audiences["guard"] {
  if (pooled === "pending") return "pending";
  const both = groups.map((id) => byGroup[id]);
  if (
    both.some((g) =>
      [g.A, g.B].some(
        (c) =>
          c.assigned < minimumPerArm ||
          c.contacted < minimumCoverage * c.assigned,
      ),
    )
  )
    return "coverage";
  if (pooled === "inconclusive") return "clear";
  const opposite = pooled === "A" ? "B" : "A";
  if (both.some((g) => higherHarm(g[pooled], g[opposite]))) return "harm";
  if (
    both.some(
      (g) =>
        g[pooled].qualified * g[opposite].assigned <
        g[opposite].qualified * g[pooled].assigned,
    )
  )
    return "reversal";
  return "clear";
}
export function validAudiences(t: {
  A: ArmCounts;
  B: ArmCounts;
  decision: Audiences["pooled"];
  audiences?: Audiences;
  research?: { isolated?: number; failed: number };
}) {
  const x = t.audiences;
  if (!x) return true;
  for (const key of ["A", "B"] as const) {
    if (groups.some((id) => x[id][key].assigned < minimumPerArm)) return false;
    for (const metric of Object.keys(t[key]) as (keyof ArmCounts)[]) {
      if (t[key][metric] !== x.focus[key][metric] + x.rest[key][metric])
        return false;
    }
  }
  if (x.guard !== assessAudiences(x.pooled, x)) return false;
  if (x.pooled === "pending") return t.decision === "pending";
  if (x.pooled !== decide(t.A, t.B, x.unmatched).decision) return false;
  if (
    t.decision === "inconclusive" &&
    t.research?.isolated !== undefined &&
    t.research.failed > 0
  )
    return true;
  return t.decision === (x.guard === "clear" ? x.pooled : "inconclusive");
}

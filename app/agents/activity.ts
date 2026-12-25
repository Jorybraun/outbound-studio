import { z } from "zod";
export const actions = {
  checking:
    "Rechecking observations and holds. Drafts remain suspended until the check finishes.",
  "lesson revoked":
    "A late correction changed the result. Review the original experiment before using its drafts.",
  observing:
    "Check the assigned drafts and record confirmed outcomes. Wait for the observation window to close.",
  "source expired": "Refresh the source and dated evidence.",
  "source blocked":
    "Check the source fields, company IDs and evidence before retrying.",
  "observations blocked": "Inspect rejected observation batches.",
  "attribution blocked":
    "Resolve conflicting assignments and missing contact evidence.",
  paused: "The operator paused planning. Continue recording opt-outs.",
  resuming: "Recheck evidence before continuing.",
  "repair blocked":
    "Review the source adapter and its failed regression check.",
  inconclusive:
    "Review sample size, contact coverage and adverse outcomes before reusing a result.",
  "needs companies": "Supply more eligible companies for both groups.",
  ready: "The next plan requires explicit model access.",
  "budget reached": "The approved number of sessions has been used.",
  "model blocked": "Check the model against the mission settings.",
  "retry scheduled": "Wait for the planned retry.",
  "planning blocked": "Inspect the failed attempts before further work.",
  "planning failed": "Review rejected proposals and recent source changes.",
  planning: "Checking a proposed workflow against the baseline.",
  "controller blocked": "Check the pinned configuration and local storage.",
  new: "Waiting for the first check.",
} as const;
const n = z.int().nonnegative().max(100000000);
const revision = z.string().regex(/^[a-f0-9]{10}$/);
const arm = z
  .strictObject({
    assigned: n,
    contacted: n,
    qualified: n,
    optOuts: n,
    wrongTeam: n,
    hardBounces: n,
    contaminated: n,
  })
  .refine((r) => r.assigned >= r.contacted && r.contacted >= r.qualified);
const stage = z
  .strictObject({ companies: n, held: n, research: n, excluded: n, review: n })
  .refine((v) => v.held + v.research + v.excluded + v.review === v.companies);
const round = z
  .strictObject({
    started: z.iso.datetime(),
    closes: z.iso.datetime(),
    a: revision,
    b: revision,
    A: arm,
    B: arm,
    selection: z.enum(["A", "B", "none"]),
    decision: z.enum(["pending", "inconclusive", "A", "B"]),
    holds: z.strictObject({ hold: n, policy: n, conflict: n, copy: n }),
    intake: stage,
    available: n,
  })
  .refine(
    (t) =>
      t.A.assigned + t.B.assigned === t.intake.review &&
      t.available <= t.intake.review &&
      Object.values(t.holds).reduce((sum, x) => sum + x, 0) === t.intake.held,
  );
const phase = z.enum(
  Object.keys(actions) as [keyof typeof actions, ...(keyof typeof actions)[]],
);
export const activitySchema = z.strictObject({
  format: z.literal("studio.activity/v1"),
  mode: z.enum(["example", "local"]),
  checked: z.iso.datetime(),
  phase,
  baseline: revision,
  sessions: n,
  rounds: z.array(round).max(100),
  work: z
    .array(
      z.strictObject({
        at: z.iso.datetime(),
        action: z.enum([
          "check",
          "baseline",
          "retain",
          "gap",
          "repair",
          "day",
          "experiment",
          "retry",
          "suspend",
          "resume",
          "controller",
        ]),
        phase: phase.optional(),
        count: n.optional(),
      }),
    )
    .max(50),
});
export type Activity = z.infer<typeof activitySchema>;

import { arm, audiencesSchema, validAudiences } from "./audiences";
import { peopleSummary } from "./people";
import { z } from "zod";
import { dailySchema } from "./daily";
import { factorySchema } from "./factory";
import { recoverySchema } from "./recovery";
import { toolIds } from "./contract";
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
export const discoverySummary = z
  .strictObject({
    boards: n,
    healthy: n,
    failed: n,
    stale: n,
    missing: n,
    postings: n,
    titleConflicts: n.optional(),
    people: peopleSummary.optional(),
    ignored: n,
    duplicates: n,
    matching: n,
    companies: n,
    unavailable: n,
    empty: n,
    unmatched: n,
    matched: n,
    eligible: n,
    held: n,
    research: n,
    excluded: n,
    reasons: z.strictObject({
      hold: n,
      policy: n,
      signal: n,
      fresh: n,
      live: n,
      uk: n,
      code: n,
      team: n,
      owner: n,
      proof: n,
      route: n,
      generic: n,
      url: n,
      conflict: n,
      copy: n,
      segment: n,
    }),
  })
  .refine(
    (v) =>
      v.boards === v.healthy + v.failed + v.stale + v.missing &&
      v.matching + (v.titleConflicts ?? 0) <= v.postings &&
      v.matched <= v.matching &&
      (!v.people ||
        (v.people.checked <= v.matched &&
          v.people.approved <= v.eligible + v.held &&
          v.people.checked - v.people.approved <= v.research)) &&
      v.companies <= v.boards &&
      v.companies - v.unavailable <= v.healthy &&
      v.unavailable <= v.boards - v.healthy &&
      (v.healthy > 0 || v.postings + v.duplicates + v.ignored === 0) &&
      v.companies === v.unavailable + v.empty + v.unmatched + v.matched &&
      v.matched === v.eligible + v.held + v.research + v.excluded &&
      v.research + v.excluded + v.held ===
        Object.values(v.reasons).reduce((a, b) => a + b, 0),
  );
export type DiscoverySummary = z.infer<typeof discoverySummary>;
const revision = z.string().regex(/^[a-f0-9]{10}$/);
const stage = z
  .strictObject({ companies: n, held: n, research: n, excluded: n, review: n })
  .refine((v) => v.held + v.research + v.excluded + v.review === v.companies);
const limit = z.int().nonnegative().max(1_000_000);
const allowance = z
  .strictObject({ daily: limit, total: limit, usedToday: limit, used: limit })
  .refine(
    (v) =>
      v.usedToday <= v.daily &&
      v.daily <= v.total &&
      v.usedToday <= v.used &&
      v.used <= v.total,
  );
const research = z
  .strictObject({
    completed: n,
    available: n,
    failed: n,
    interrupted: n,
    running: n,
    pending: n,
    isolated: n.optional(),
    sessions: n,
  })
  .refine(
    (r) =>
      r.available <= r.completed &&
      r.sessions >= r.completed + r.running + r.failed + r.interrupted,
  );
const round = z
  .strictObject({
    started: z.iso.datetime(),
    closes: z.iso.datetime(),
    a: revision,
    b: revision,
    A: arm,
    B: arm,
    audiences: audiencesSchema.optional(),
    selection: z.enum(["A", "B", "none"]),
    decision: z.enum(["pending", "inconclusive", "A", "B"]),
    holds: z.strictObject({ hold: n, policy: n, conflict: n, copy: n }),
    intake: stage,
    research: research.optional(),
    available: n,
  })
  .refine(
    (t) =>
      validAudiences(t) &&
      t.A.assigned + t.B.assigned === t.intake.review &&
      t.available <= t.intake.review &&
      (!t.research ||
        (t.research.available <= t.available &&
          t.research.completed +
            t.research.failed +
            t.research.interrupted +
            t.research.running +
            t.research.pending +
            (t.research.isolated ?? 0) <=
            t.intake.review)) &&
      Object.values(t.holds).reduce((sum, x) => sum + x, 0) === t.intake.held,
  );
const phase = z.enum(
  Object.keys(actions) as [keyof typeof actions, ...(keyof typeof actions)[]],
);
export const activitySchema = z
  .strictObject({
    format: z.literal("studio.activity/v1"),
    mode: z.enum(["example", "local", "rehearsal"]),
    rehearsal: z
      .strictObject({
        revision: z.string().regex(/^[0-9a-f]{64}$/),
        calls: z
          .array(
            z
              .array(z.enum(toolIds))
              .max(toolIds.length)
              .refine((ids) => new Set(ids).size === ids.length),
          )
          .min(1)
          .max(10),
      })
      .optional(),
    checked: z.iso.datetime(),
    phase,
    baseline: revision,
    sessions: n,
    daily: dailySchema.optional(),
    factory: factorySchema.optional(),
    recovery: recoverySchema.optional(),
    discovery: discoverySummary.optional(),
    allowance: allowance.optional(),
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
            "roles reviewed",
            "research completed",
            "research failed",
            "research interrupted",
            "software watching",
            "software isolated",
            "software testing",
            "software review",
            "software blocked",
            "software stopped",
            "software resolved",
            "software unavailable",
          ]),
          phase: phase.optional(),
          count: n.optional(),
        }),
      )
      .max(50),
  })
  .refine((v) =>
    v.allowance
      ? v.rounds.every((r) => r.research) &&
        v.rounds.reduce(
          (total, r) => total + (r.research?.sessions ?? 0),
          0,
        ) === v.allowance.used
      : v.rounds.every((r) => !r.research),
  )
  .refine((v) => {
    if (v.rounds.some((t) => t.audiences)) {
      if (
        !v.allowance ||
        v.mode === "rehearsal" ||
        v.rounds.some(
          (t) =>
            !t.audiences ||
            Date.parse(v.checked) < Date.parse(t.closes) !==
              (t.decision === "pending") ||
            (t.selection !== "none" && t.selection !== t.decision),
        )
      )
        return false;
    }
    if (v.daily) {
      const d = v.daily;
      if (
        v.mode === "rehearsal" ||
        !v.allowance ||
        d.nextAt <= v.checked ||
        Date.parse(d.nextAt) - Date.parse(v.checked) > 3600000 ||
        d.days.some((entry, i) => {
          const trial = v.rounds[entry.round - 1];
          if (
            !trial?.research ||
            entry.firstAt < trial.started ||
            entry.lastAt > v.checked ||
            entry.events.some((e) => e.at > v.checked) ||
            entry.a > trial.A.assigned ||
            entry.b > trial.B.assigned ||
            entry.waiting > trial.intake.review ||
            (!i &&
              entry.state !== "closed" &&
              (entry.round !== v.rounds.length ||
                entry.day !== v.checked.slice(0, 10)))
          )
            return true;
          const all = d.days.filter((q) => q.round === entry.round);
          const sum = (
            k: "a" | "b" | "completed" | "failed" | "interrupted" | "running",
          ) => all.reduce((n, q) => n + q[k], 0);
          return (
            sum("a") > trial.A.assigned ||
            sum("b") > trial.B.assigned ||
            sum("completed") > trial.research.completed ||
            sum("failed") > trial.research.failed ||
            sum("interrupted") > trial.research.interrupted ||
            sum("running") > trial.research.running
          );
        })
      )
        return false;
    }
    if (
      v.factory &&
      (v.mode === "rehearsal" ||
        !v.discovery?.healthy ||
        v.factory.lastAt > v.checked ||
        (v.factory.state !== "stopped" &&
          v.factory.affected !== (v.discovery.titleConflicts ?? 0)))
    )
      return false;
    if (
      v.rounds.some(
        (t) =>
          (t.research?.isolated !== undefined) !== !!v.recovery ||
          (t.research?.isolated ?? 0) > t.available,
      )
    )
      return false;
    if (
      v.recovery &&
      (v.mode === "rehearsal" ||
        !v.allowance ||
        v.recovery.cases.some((c) => {
          const t = v.rounds[c.round - 1];
          const edit = v.recovery?.rewrites?.cases.find((e) => e.id === c.id);
          const used = c.successes + (edit?.successes ?? 0);
          const withheld =
            (["rolled back", "stopped"].includes(c.state) ? c.successes : 0) +
            (edit && ["stopped", "rolled back"].includes(edit.state)
              ? edit.successes
              : 0);
          return (
            !t?.research ||
            t.selection !== "none" ||
            !["pending", "inconclusive"].includes(t.decision) ||
            used > t.research.completed ||
            withheld > t.research.completed - t.research.available ||
            !t.research.failed
          );
        }))
    )
      return false;
    if (v.mode !== "rehearsal") return !v.rehearsal;
    const t = v.rounds[0];
    const r = t?.research;
    return (
      v.phase === "observing" &&
      v.rounds.length === 1 &&
      v.sessions === 1 &&
      !v.discovery &&
      v.work.length === 4 &&
      new Set(v.work.map((e) => e.action)).size === 4 &&
      v.work.every((e) => {
        if (e.at !== v.checked) return false;
        if (e.action === "check")
          return e.phase === "observing" && e.count === undefined;
        if (e.phase !== undefined) return false;
        if (e.action === "experiment") return e.count === t.intake.review;
        if (e.action === "research completed") return e.count === 1;
        return e.action === "day" && e.count === undefined;
      }) &&
      t.decision === "pending" &&
      t.selection === "none" &&
      [t.A, t.B].every(
        (a) =>
          a.assigned >= 30 &&
          a.contacted +
            a.qualified +
            a.optOuts +
            a.wrongTeam +
            a.hardBounces +
            a.contaminated ===
            0,
      ) &&
      t.a === v.baseline &&
      t.a !== t.b &&
      !!r &&
      r.completed === 1 &&
      r.available === 1 &&
      r.pending === t.intake.review - 1 &&
      r.running + r.failed + r.interrupted === 0 &&
      v.rehearsal?.calls.length === r.sessions &&
      v.rehearsal.revision.startsWith(v.baseline) &&
      t.available === t.intake.review &&
      v.allowance?.usedToday === r.sessions
    );
  });
export type Activity = z.infer<typeof activitySchema>;

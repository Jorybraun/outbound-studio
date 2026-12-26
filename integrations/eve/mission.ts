import { z } from "zod";
import {
  split,
  partition,
  audienceRules,
  routeHistory,
  requireRevision,
} from "./audience";
import { minimumPerArm } from "../../app/agents/audiences";
import { discoverySummary } from "../../app/agents/activity";
import { discoverySchema, rowKey, evidenceSchema } from "./discovery";
import { compileSource } from "./discovery-host";
import { requirements } from "./recovery-store";
import { requirements as codeRequirements } from "./factory-compiler";
import { editContract } from "./rewrite-program";
import { limits } from "./queue-store";
import { chain, start } from "../../app/agents/chain";
import { graphSchema, toolIds } from "../../app/agents/contract";
import { Book, ThinArm, workspace, type Campaign } from "./book";
import { feedSchema, readFeed } from "./feed";
import { compile, digest, assess, type Graph, type Cohort } from "./graph";
import { design, type Model } from "./operator";
import { receiptSchema } from "./outcomes";

export const missionSchema = z
  .strictObject({
    format: z.literal("studio.mission/v1"),
    workspace,
    source: feedSchema,
    discovery: discoverySchema.optional(),
    workflow: graphSchema.optional(),
    audienceTest: split.optional(),
    objective: z.string().trim().min(5).max(2400),
    days: z.int().min(1).max(365),
    directorSessions: limits.optional(),
    factorySessions: limits.optional(),
    rewriteSessions: limits.optional(),
    repairSessions: limits.optional(),
    specialistSessions: limits.optional(),
    maxPlanningSessions: z.int().min(1).max(100),
    maxAgeHours: z.int().min(1).max(8760),
    tools: z.array(z.enum(toolIds)).max(toolIds.length),
    model: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/)
      .max(100),
  })
  .superRefine((c, ctx) => {
    if (
      c.audienceTest &&
      (c.workflow ||
        !c.tools.includes("role_source") ||
        !c.tools.includes("team_owner") ||
        !c.specialistSessions ||
        c.specialistSessions.daily < 3)
    )
      ctx.addIssue({
        code: "custom",
        path: ["audienceTest"],
        message:
          "Split research needs a delegated graph, role_source, team_owner and a budget for three specialists.",
      });
    if (c.directorSessions && !c.specialistSessions)
      ctx.addIssue({
        code: "custom",
        path: ["directorSessions"],
        message: "Daily plans require a specialist session budget.",
      });
    if (c.factorySessions && !c.discovery)
      ctx.addIssue({
        code: "custom",
        path: ["factorySessions"],
        message: "Software maintenance requires a registered discovery source.",
      });
    if (
      c.rewriteSessions &&
      (!c.repairSessions || c.rewriteSessions.daily < 5)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rewriteSessions"],
        message:
          "A specialist edit requires enabled recovery and at least five reserved edit sessions.",
      });
    }
    if (
      c.repairSessions &&
      (c.workflow || !c.specialistSessions || c.repairSessions.daily < 5)
    )
      ctx.addIssue({
        code: "custom",
        path: ["repairSessions"],
        message:
          "Use a delegated specialist queue, at least five test sessions and no fixed workflow.",
      });
    if (!c.workflow) return;
    const invalid = (message: string) =>
      ctx.addIssue({ code: "custom", path: ["workflow"], message });
    try {
      const { agents } = chain(c.workflow);
      if (!agents.length)
        invalid("Add an agent to the canvas before creating a mission.");
      if (agents.some((a) => a.tools.some((id) => !c.tools.includes(id))))
        invalid("The workflow needs a tool outside the mission grant.");
      const named = new Set(
        agents.map((a) => a.model).filter((m) => m !== "workspace/default"),
      );
      if (
        named.size > 1 ||
        (named.size && c.model !== "fixture/offline" && !named.has(c.model))
      )
        invalid(
          "Use at most one named provider and match it to the mission model.",
        );
      if (c.specialistSessions && c.specialistSessions.daily < agents.length)
        invalid("Allow at least one complete run of the workflow.");
    } catch {
      invalid(
        "Keep one valid canvas chain with every check and a manual review.",
      );
    }
  });
export type Mission = z.infer<typeof missionSchema>;
const trial = z.strictObject({
  seal: z.string().optional(),
  id: z.string(),
  learned: z.string().nullable(),
  selected: z.enum(["A", "B"]).optional(),
});
export const stateSchema = z.strictObject({
  directorSessions: limits.optional(),
  sourceDeadline: z.iso.datetime().optional(),
  factorySessions: limits.optional(),
  rewriteSessions: limits.optional(),
  repairSessions: limits.optional(),
  discovery: discoverySummary.optional(),
  maxAgeHours: z.int().positive().optional(),
  specialistSessions: limits.optional(),
  inputs: z.string().optional(),
  present: z.array(z.string()).optional(),
  version: z.literal(1),
  config: z.string(),
  trials: z.array(trial),
  sessions: z.int(),
  failures: z.int(),
  repairFailure: z
    .strictObject({
      at: z.iso.datetime(),
      attempts: z.int(),
      alias: z.string(),
    })
    .nullable()
    .default(null),
  smallPool: z.string().nullable().default(null),
  lastAttempt: z.string().nullable(),
  lastCheck: z.string().nullable(),
  lastDigest: z.string().nullable(),
  phase: z.string(),
  next: z.string(),
  paused: z.boolean(),
  baseline: z.string(),
  repairs: z.array(z.string()),
  latest: z.record(z.string(), z.unknown()),
});
type State = z.infer<typeof stateSchema>;
type Batch = z.infer<typeof batch>;
const batch = z.strictObject({
  campaign: z.string().regex(/^[0-9a-f]{64}$/),
  receipts: z.array(receiptSchema).max(50000),
});
const hour = 3600000;
// Pinned missions preserve the initial graph for every template comparison.
// No agent may silently gain a tool even if the mission grants it elsewhere.
export function sameWorkflow(pinned: Graph, proposed: Graph) {
  const fixed = (graph: Graph) =>
    digest({
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.kind === "draft" ? { id: n.id, kind: n.kind, next: n.next } : n,
      ),
    });
  return fixed(pinned) === fixed(proposed);
}
function root(config: Mission) {
  if (config.workflow) return compile(config.workflow);
  const original = start();
  for (const node of original.nodes)
    if (node.kind === "agent")
      node.tools = node.tools.filter((id) => config.tools.includes(id));
  return compile(original);
}
function initial(c: Mission): State {
  return {
    config: digest(c),
    specialistSessions: c.specialistSessions,
    factorySessions: c.factorySessions,
    directorSessions: c.directorSessions,
    rewriteSessions: c.rewriteSessions,
    repairSessions: c.repairSessions,
    version: 1,
    trials: [],
    sessions: 0,
    failures: 0,
    repairFailure: null,
    smallPool: null,
    lastAttempt: null,
    lastCheck: null,
    lastDigest: null,
    phase: "new",
    paused: false,
    baseline: root(c).revision,
    repairs: [],
    latest: {},
    next: "Inspect the source and plan a paired experiment.",
  };
}
const contextRules = {
  format: "studio.outbound/v1",
  unit: "one stable company ID",
  target: "qualified conversations per assigned company",
  stop: "All evidence checks must pass before agents or drafts. Holds and prior contacts take precedence.",
  uncertainty:
    "If an inconclusive comparison had strong exposure and no harms, keep the original control, explain why the new test differs and never claim a winner.",
  evidence:
    "Keep every eligible company in both arms. Vary the draft for all of them, with at most 65 words. Do not repeat retired copy.",
  authority:
    "Drafts only. A human reviews the exact text. No external commands, sending, deployment or expansion of tool grants.",
};
const requiredCoverage = 0.8;
const fingerprint = (r: ReturnType<Book["outcome"]>) =>
  digest([
    r.decision,
    r.arms,
    r.unmatched,
    ...(r.audiences ? [r.audiences] : []),
  ]);
const copy = (g: Graph) =>
  digest(
    g.nodes.filter((n) => n.kind === "draft").map((n) => [n.subject, n.body]),
  );
function lesson(plan: Campaign, r: ReturnType<Book["outcome"]>) {
  const id = plan.id;
  return {
    id,
    decision: r.decision,
    reason: r.reason,
    hypothesis: plan.hypothesis,
    ...(r.audiences ? { audiences: r.audiences } : {}),
    arms: r.arms,
    closesAt: r.closesAt,
    revisionA: plan.experiment.revisionA,
    revisionB: plan.experiment.revisionB,
  };
}
export function workContext(book: Book) {
  // Do not give a model arbitrary log text, names, record keys, paths or error strings.
  const actions = new Set([
    "agent started",
    "agent failed",
    "agent completed",
    "research completed",
    "research failed",
    "research interrupted",
    "proposal compared",
    "planning stopped",
    "proposal rejected",
    "experiment registered",
    "evidence evaluated",
    "execution blocked",
    "awaiting review",
    "stopped",
    "mission check",
    "mission paused",
    "missed checks",
    "roles reviewed",
    "daily planned",
    "daily reached",
    "daily deferred",
    "daily blocked",
    "daily suspended",
    "daily closed",
  ]);
  return book
    .history(100)
    .filter((r) => actions.has(r.action))
    .slice(0, 25)
    .map(({ seq, at, action }) => ({ seq, at, action }));
}

// Schedule real deadlines between UTC checks. Delay is bounded by the host poll.
export function nextWake(
  book: Book,
  s: Pick<
    State,
    | "lastCheck"
    | "lastAttempt"
    | "failures"
    | "repairFailure"
    | "trials"
    | "directorSessions"
    | "sourceDeadline"
    | "phase"
  >,
) {
  if (!s.lastCheck) return null;
  const time = Date.parse(s.lastCheck);
  const candidates = [(Math.floor(time / hour) + 1) * hour];
  const retry =
    s.directorSessions && book.daily.retryTime(s.lastCheck, s.directorSessions);
  if (retry) candidates.push(retry);
  if (s.sourceDeadline) candidates.push(Date.parse(s.sourceDeadline));
  if (s.lastAttempt && s.failures)
    candidates.push(Date.parse(s.lastAttempt) + hour);
  if (s.repairFailure) candidates.push(Date.parse(s.repairFailure.at) + hour);
  const last = s.trials.at(-1);
  if (last && s.phase === "observing") {
    const ex = book.get(last.id).experiment;
    candidates.push(Date.parse(ex.startedAt) + ex.windowDays * 24 * hour);
  }
  return new Date(
    Math.min(...candidates.filter((t) => t > time)),
  ).toISOString();
}
export function status(book: Book, now = new Date()) {
  const saved = book.standing();
  if (!saved) return null;
  const { present: _ids, inputs: _input, ...s } = stateSchema.parse(saved);
  const at = now.toISOString();
  const nextCheck = nextWake(book, s);
  const daily =
    s.directorSessions && nextCheck
      ? book.daily.summary(
          at,
          nextCheck,
          s.directorSessions,
          s.lastCheck!,
          s.trials.length,
        )
      : undefined;
  const observed =
    s.factorySessions && s.discovery?.healthy
      ? book.factory.summary(at)
      : undefined;
  const factory =
    observed &&
    (observed.affected === (s.discovery?.titleConflicts ?? 0) ||
      observed.state === "stopped")
      ? observed
      : undefined;
  const recovery = s.repairSessions
    ? book.recovery.summary(s.repairSessions, at, s.rewriteSessions)
    : undefined;
  return {
    ...(daily ? { daily } : {}),
    ...(factory ? { factory, codeRequirements } : {}),
    ...(recovery ? { recovery, requirements } : {}),
    ...(s.rewriteSessions ? { editContract } : {}),
    priorities: [
      ...(s.discovery?.people?.ready &&
      !s.paused &&
      ["needs companies", "observing", "ready", "inconclusive"].includes(
        s.phase,
      )
        ? [
            "Review " +
              s.discovery.people.ready +
              " hiring matches in People using review-roles.",
          ]
        : []),
      ...(daily?.days[0]
        ? [
            daily.days[0].issue
              ? "Check the daily research plan. The current issue is " +
                daily.days[0].issue +
                "."
              : "Research plan " +
                daily.days[0].state +
                ". " +
                daily.days[0].completed +
                " completed from " +
                (daily.days[0].a + daily.days[0].b) +
                " attempts against a target of " +
                daily.days[0].target +
                ".",
          ]
        : []),
      ...(factory?.state === "review"
        ? ["Review the verified title patch before merging."]
        : factory?.affected
          ? [
              "Check quarantined job titles and the latest software test results.",
            ]
          : []),
      ...(recovery?.cases.some(
        (c) =>
          ["isolated", "blocked", "rolled back", "stopped"].includes(c.state) &&
          !recovery.rewrites?.cases.some(
            (r) => r.id === c.id && r.state === "active",
          ) &&
          c.round === s.trials.length,
      )
        ? ["Inspect isolated steps before scheduling dependent work."]
        : []),
      s.next,
      "Recheck source permissions, freshness and new holds.",
      "Review outcome attribution and campaign coverage.",
    ],
    nextCheck,
    workspace: book.workspace,
    ...s,
    overdue:
      !!s.lastCheck && now.getTime() - Date.parse(s.lastCheck) > 2 * hour,
    results: s.trials.map((t) =>
      lesson(book.get(t.id), book.outcome(t.id, at)),
    ),
    work: book.history(40),
  };
}
export function pauseMission(book: Book, pause: boolean) {
  const token = book.acquire();
  if (!token) throw Error("Controller is active.");
  try {
    const state = stateSchema.parse(book.standing());
    state.paused = pause;
    state.phase = pause ? "paused" : "resuming";
    state.next = pause
      ? "Automation suspended by operator. Existing holds remain in force."
      : "Recheck all evidence before continuing.";
    state.lastDigest = null;
    book.suspendWork(token, state);
    book.note("mission", pause ? "mission paused" : "mission resumed", {
      next: state.next,
    });
  } finally {
    book.release(token);
  }
}

export function suspendOnFault(book: Book) {
  const token = book.acquire();
  if (!token) return;
  try {
    const s = stateSchema.safeParse(book.standing());
    if (!s.success) return;
    book.suspendWork(token, {
      ...s.data,
      phase: "controller blocked",
      lastDigest: null,
      next: "Restore the pinned configuration or check storage before retrying.",
    });
  } finally {
    book.release(token);
  }
}
export type CycleInput = {
  feed: unknown;
  observations: unknown;
  now?: Date;
  model?: Model;
  // Optional trusted host hook. A model cannot select a path or execute code.
  repair?: (alias: string) => Promise<{ ticket: string; revision: string }>;
  stillCurrent?: () => boolean;
  signal?: AbortSignal;
};
export async function cycleMission(
  book: Book,
  config: Mission,
  input: CycleInput,
) {
  const c = missionSchema.parse(config);
  if (c.workspace !== book.workspace)
    throw Error("Wrong workspace for this mission.");
  const now = input.now ?? new Date(),
    at = now.toISOString();
  const token = book.acquire();
  if (!token) return { phase: "busy", next: "Another worker has the lease." };
  try {
    const saved = book.standing();
    const s = saved ? stateSchema.parse(saved) : initial(c);
    if (s.config !== digest(c))
      throw Error("Configuration differs from the saved mission.");
    if (s.lastCheck && at < s.lastCheck) throw Error("Clock moved backwards.");
    if (c.repairSessions) book.recovery.reconcile(at);
    const previous = s.lastCheck;
    const missed = previous
      ? Math.floor(now.getTime() / hour) -
        Math.floor(Date.parse(previous) / hour) -
        1
      : 0;
    if (missed > 0)
      book.note("mission", "missed checks", {
        hours: missed,
        since: previous,
        at,
      });
    s.lastCheck = at;
    delete s.sourceDeadline;
    s.maxAgeHours = c.maxAgeHours;
    s.inputs = digest([input.feed, input.observations]);
    s.present = [];
    let currentRows = new Map<string, string>();
    const finish = (
      phase: string,
      next: string,
      metrics: Record<string, unknown> = {},
    ) => {
      const key = digest([
        at.slice(0, 13),
        phase,
        next,
        metrics,
        s.sessions,
        s.trials.length,
      ]);
      const replayed = s.lastDigest === key;
      const active = s.trials.at(-1);
      if (phase === "observing" && active) {
        // A verified row can disappear or change without failing a check.
        // Never let an updated owner inherit the prior owner's assignment.
        s.present = book
          .snapshot(active.id)
          .rows.filter(
            (row) => currentRows.get(row.id) === rowKey(row, !!c.discovery),
          )
          .map((row) => row.id);
      }
      Object.assign(s, { phase, next, lastDigest: key, latest: metrics });
      book.saveStanding(token, s);
      if (!replayed)
        book.note("mission", "mission check", { at, phase, next, ...metrics });
      return { phase, next, replayed, metrics };
    };
    // Process observations before planning. An outage cannot hide newly supplied opt-outs.
    if (s.trials.length)
      book.saveStanding(token, {
        ...s,
        phase: "checking",
        next: "Revalidating observations and holds.",
      });
    let bad = 0;
    const observations = z
      .array(z.unknown())
      .max(1000)
      .safeParse(input.observations);
    if (!observations.success) bad++;
    else
      for (const value of observations.data) {
        const parsed = batch.safeParse(value);
        if (
          !parsed.success ||
          !s.trials.some((t) => t.id === parsed.data.campaign)
        ) {
          bad++;
          continue;
        }
        const { campaign, receipts }: Batch = parsed.data;
        try {
          book.record(campaign, receipts, at, token);
        } catch {
          bad++;
        }
      }
    book.tick(now);
    let reviewDeadline = Infinity;
    let parsed: ReturnType<typeof readFeed>;
    try {
      if (c.discovery) {
        delete s.discovery;
        const evidence = evidenceSchema.safeParse(
          (input.feed as { evidence?: unknown } | null)?.evidence,
        );
        if (evidence.success) {
          const approved = new Set(c.discovery.targets.map((t) => t.id));
          book.blockCompanies(
            evidence.data.accounts
              .filter(
                (a) =>
                  approved.has(a.id) && a.suppression?.status === "blocked",
              )
              .map((a) => a.id),
          );
        }
        const material = compileSource(book, c, input.feed, now);
        s.discovery = material.summary;
        for (const offer of material.requests)
          reviewDeadline = Math.min(
            reviewDeadline,
            Date.parse(offer.item.expires),
          );
        book.boards.save(token, material.records, at);
        // Honor explicit opt-outs even if every board is offline.
        book.honorHolds(material.cohort, true);
        if (!material.summary.healthy)
          return finish(
            "source blocked",
            "Restore a current board snapshot. No roles have been confirmed closed.",
            { source: c.source.id },
          );
        if (c.factorySessions && !s.paused) {
          try {
            book.factory.observe(
              s.config,
              material.summary.titleConflicts ?? 0,
              c.factorySessions,
              at,
            );
          } catch {
            // A policy file outside the grammar disables repair, not holds or intake.
            book.note("mission", "software unavailable", { at });
          }
        }
        parsed = readFeed(material.cohort, c.source);
      } else parsed = readFeed(input.feed, c.source);
    } catch (e) {
      const reason =
        e instanceof z.ZodError
          ? "Source schema or evidence is invalid."
          : e instanceof Error
            ? e.message
            : "Source unavailable.";
      return finish("source blocked", "Fix the source before retrying.", {
        source: c.source.id,
        reason,
      });
    }
    const { cohort, alias, droppedDuplicates } = parsed;
    const age = now.getTime() - Date.parse(cohort.asOf);
    if (!c.discovery) book.honorHolds(cohort);
    const oldEvidence = cohort.rows.filter((row) =>
      Object.values(row.evidence).some(
        (e) =>
          e.status === "verified" &&
          now.getTime() - Date.parse(e.observedAt) > c.maxAgeHours * hour,
      ),
    ).length;
    if (age < 0 || age > c.maxAgeHours * hour || oldEvidence)
      return finish(
        "source expired",
        "Supply a current snapshot with a valid observation time.",
        { asOf: cohort.asOf, oldEvidence },
      );
    let earliest = Date.parse(cohort.asOf);
    for (const row of cohort.rows)
      for (const fact of Object.values(row.evidence)) {
        if (fact.status === "verified")
          earliest = Math.min(earliest, Date.parse(fact.observedAt));
      }
    s.sourceDeadline = new Date(
      Math.min(
        reviewDeadline,
        earliest + c.maxAgeHours * hour + (c.discovery?.people ? 0 : 1),
      ),
    ).toISOString();
    currentRows = new Map(
      cohort.rows.map((row) => [row.id, rowKey(row, !!c.discovery)]),
    );
    if (bad)
      return finish(
        "observations blocked",
        "Resolve the rejected observation batches before planning.",
        { bad },
      );
    if (s.paused)
      return finish("paused", "Automation suspended by the operator.");
    let baseline = root(c).graph;
    const retired = new Set([copy(baseline)]);
    const learned: object[] = [];
    let lastRoutes: ReturnType<typeof routeHistory> | undefined;
    let previousResult: ReturnType<Book["outcome"]>["audiences"];
    const templates = (g: Graph) =>
      g.nodes.flatMap((n) =>
        n.kind === "draft"
          ? [
              digest(
                [n.subject, n.body].map((t) =>
                  t.toLowerCase().replace(/\s+/g, " "),
                ),
              ),
            ]
          : [],
      );
    const pastTemplates = new Set(templates(baseline));
    for (const t of s.trials) {
      const trial = book.get(t.id),
        r = book.outcome(t.id, at);
      retired.add(copy(trial.candidate));
      if (c.audienceTest) {
        if (
          !t.seal ||
          t.seal !== digest(trial) ||
          !trial.audienceTest ||
          digest(trial.audienceTest.split) !== digest(c.audienceTest) ||
          !r.audiences
        )
          return finish(
            "controller blocked",
            "The saved audience plan differs from the registered experiment.",
          );
        lastRoutes = routeHistory(trial.candidate);
        previousResult = r.audiences;
        for (const key of templates(trial.candidate)) pastTemplates.add(key);
      }
      const evidence = fingerprint(r);
      if (t.learned && t.learned !== evidence) {
        s.baseline = trial.experiment.revisionA;
        return finish(
          "lesson revoked",
          "Late evidence changed a prior decision. Revert to its control and quarantine dependent proposals.",
          { campaign: t.id, rollback: s.baseline },
        );
      }
      if (r.arms.A.contaminated || r.arms.B.contaminated || r.unmatched)
        return finish(
          "attribution blocked",
          "Check crossovers and outcomes without a prior contact.",
          {
            campaign: t.id,
            unmatched: r.unmatched,
            contaminated: r.arms.A.contaminated + r.arms.B.contaminated,
          },
        );
      if (r.decision === "pending")
        return finish(
          "observing",
          "Await confirmed observations until the fixed window closes.",
          {
            campaign: t.id,
            closesAt: r.closesAt,
            contacts: r.arms.A.contacted + r.arms.B.contacted,
          },
        );
      if (
        r.audiences?.guard === "coverage" ||
        (r.decision === "inconclusive" &&
          r.arms.A.hardBounces +
            r.arms.B.hardBounces +
            r.arms.A.optOuts +
            r.arms.B.optOuts +
            r.arms.A.wrongTeam +
            r.arms.B.wrongTeam >
            0) ||
        Math.min(r.arms.A.coverage ?? 0, r.arms.B.coverage ?? 0) <
          requiredCoverage
      )
        return finish(
          "inconclusive",
          r.decision === "inconclusive"
            ? r.reason
            : "At least 80% contact coverage is required in each arm before reusing a winner.",
          { campaign: t.id },
        );
      baseline = r.decision === "B" ? trial.candidate : trial.baseline;
      s.baseline = compile(baseline).revision;
      learned.push(lesson(trial, r));
      if (!t.learned) {
        t.learned = evidence;
        if (r.decision !== "inconclusive") t.selected = r.decision;
        book.note(
          "mission",
          r.decision === "inconclusive"
            ? "control retained"
            : "baseline selected",
          {
            at,
            campaign: t.id,
            arm: r.decision,
            revision: s.baseline,
            next: "Revalidate on fresh companies before opening another experiment.",
          },
        );
        book.saveStanding(token, s);
      }
    }

    if (alias && input.repair && !s.repairs.includes(alias)) {
      const prior = s.repairFailure;
      if (
        prior &&
        (prior.attempts >= 3 || now.getTime() - Date.parse(prior.at) < hour)
      )
        return finish(
          "repair blocked",
          "Review the failed adapter check before retrying.",
          { alias, attempts: prior.attempts },
        );
      s.repairFailure = { alias, attempts: (prior?.attempts ?? 0) + 1, at };
      book.saveStanding(token, s);
      try {
        const ticket = await input.repair(alias);
        s.repairs.push(alias);
        s.repairFailure = null;
        book.note("mission", "repair verified", {
          alias,
          ...ticket,
          at,
          next: "Review the isolated patch before any merge.",
        });
        book.saveStanding(token, s);
      } catch {
        return finish(
          "repair blocked",
          "The isolated regression check failed. Review the source adapter before retrying.",
          { alias },
        );
      }
    }
    // A prior assignment is excluded even when the company was never contacted.
    const prior = book.assigned();
    const pool: Cohort = {
      ...cohort,
      rows: cohort.rows.filter((row) => !prior.has(row.id)),
    };
    const snapshot = book.guard(pool);
    const analysis = assess(baseline, snapshot);
    const eligible = analysis.decisions.filter((d) => d.status === "review");

    const metrics = {
      source: c.source.id,
      asOf: cohort.asOf,
      alias,
      droppedDuplicates,
      skipped: cohort.rows.length - pool.rows.length,
      ...analysis.summary,
    };
    const ids = eligible.map((d) => d.id).sort();
    const groups = c.audienceTest
      ? partition(snapshot, ids, c.audienceTest)
      : undefined;
    const poolKey = digest(groups ?? ids);
    if (
      groups &&
      Math.min(groups.focus.length, groups.rest.length) < 2 * minimumPerArm
    )
      return finish(
        "needs companies",
        "Supply at least 60 eligible companies from each audience before requesting a comparison.",
        metrics,
      );
    if (eligible.length < 60 || s.smallPool === poolKey)
      return finish(
        "needs companies",
        "Supply fresh eligible companies. Each arm needs at least 30 assignments.",
        metrics,
      );
    if (s.sessions >= c.maxPlanningSessions)
      return finish(
        "budget reached",
        "The authorized planning session limit has been reached.",
        metrics,
      );
    if (s.failures >= 3)
      return finish(
        "planning blocked",
        "Three planning attempts failed. Inspect the tool log before allowing another attempt.",
        metrics,
      );
    if (
      s.lastAttempt &&
      s.failures &&
      Date.parse(s.lastAttempt) + hour > now.getTime()
    )
      return finish(
        "retry scheduled",
        "Wait an hour before retrying the failed plan.",
        metrics,
      );
    if (!input.model)
      return finish(
        "ready",
        "A model session needs explicit authorization.",
        metrics,
      );
    if (
      typeof input.model === "string" &&
      (input.model !== c.model ||
        c.model === "workspace/default" ||
        c.model === "fixture/offline")
    )
      return finish(
        "model blocked",
        "The authorized provider differs from the mission.",
        metrics,
      );
    if (typeof input.model !== "string" && c.model !== "fixture/offline")
      throw Error("A scripted drill must use a fixture mission.");
    s.sessions++;
    s.failures++;
    s.lastAttempt = at;
    s.phase = "planning";
    s.next = "Recheck assignments and safety conditions before registration.";
    book.saveStanding(token, s);
    const previousIds = s.trials.map((t) => [t.id, t.learned]);
    const commit = (plan: Campaign) => {
      if (input.stillCurrent && !input.stillCurrent())
        throw Error("Inputs changed while planning.");
      if (
        previousIds.some(
          ([id, key]) => fingerprint(book.outcome(id!, at)) !== key,
        )
      )
        throw Error("Stale outcome.");
      if (plan.experiment.companyIds.length !== eligible.length)
        throw Error("Eligibility changed.");
      return {
        ...s,
        failures: 0,
        phase: "observing",
        next: "Inspect assigned drafts.",
        trials: [
          ...s.trials,
          { id: plan.id, learned: null, seal: digest(plan) },
        ],
      };
    };
    try {
      const plan = await design(book, c.objective, pool, input.model, c.days, {
        token,
        signal: input.signal,
        baseline,
        copyOnly: !!c.workflow,
        ...(c.audienceTest
          ? { audience: { split: c.audienceTest, tools: c.tools } }
          : {}),
        at,
        lessons: learned.slice(-12),
        context: {
          rules: contextRules,
          ...(groups
            ? {
                audiences: {
                  rules: audienceRules,
                  lastProposal: lastRoutes,
                  eligible: {
                    focus: groups.focus.length,
                    rest: groups.rest.length,
                  },
                },
              }
            : {}),
          ...(c.repairSessions
            ? {
                requirements,
                incidents: book.recovery
                  .summary(c.repairSessions, at)
                  .cases.slice(0, 10),
              }
            : {}),
          ...(c.rewriteSessions && c.repairSessions
            ? {
                editContract,
                edits: book.recovery
                  .summary(c.repairSessions, at, c.rewriteSessions)
                  .rewrites?.cases.slice(0, 10),
              }
            : {}),
          ...(c.factorySessions
            ? { codeRequirements, software: book.factory.summary(at) }
            : {}),
          ...(c.directorSessions
            ? {
                recentPlans: book.daily
                  .history()
                  .map(({ events, ...day }) => day),
              }
            : {}),
          grants: c.tools,
          specialistSessions: c.specialistSessions,
          reserved: c.specialistSessions
            ? book.research.usage(at.slice(0, 10))
            : undefined,
          baseline: s.baseline,
          work: workContext(book),
          source: c.source.id,
          discovery: s.discovery,
          summary: analysis.summary,
        },
        verify(graph, ids) {
          if (c.workflow && !sameWorkflow(c.workflow, graph))
            throw Error(
              "Keep the exact canvas workflow and change only the draft.",
            );
          if (
            graph.nodes.some(
              (n) =>
                n.kind === "agent" &&
                n.tools.some((tool) => !c.tools.includes(tool)),
            )
          )
            throw Error("Use only the granted tools.");
          if (c.audienceTest) {
            if (templates(graph).some((key) => pastTemplates.has(key)))
              throw Error(
                "Submit new copy in both audiences. An earlier template was repeated.",
              );
            if (lastRoutes && previousResult)
              requireRevision(graph, lastRoutes, previousResult);
          }
          if (retired.has(copy(graph)))
            throw Error(
              "Propose a new draft, distinct from earlier revisions.",
            );
          if (ids.length !== eligible.length)
            throw Error("Preserve every eligible company in both arms.");
        },
        commit,
      });
      const durable = stateSchema.parse(book.standing());
      Object.assign(s, durable);
      return finish(
        "observing",
        "Inspect assigned templates and record only confirmed outcomes.",
        {
          ...metrics,
          campaign: plan.id,
          assigned: plan.experiment.companyIds.length,
        },
      );
    } catch (e) {
      if (e instanceof ThinArm) {
        s.smallPool = poolKey;
        s.failures--;
        return finish(
          "needs companies",
          groups
            ? "At least one audience had fewer than 30 companies in A or B. Expand that audience before trying again."
            : "One assigned group had fewer than 30 companies. Expand the source before trying again.",
          metrics,
        );
      }
      // Registration and the trial pointer commit atomically. Even a failure writing a
      // subsequent log must never roll the pointer back to pre-registration state.
      Object.assign(s, stateSchema.parse(book.standing()));
      if (s.trials.length > previousIds.length)
        return finish(
          "observing",
          "The registration completed. Inspect the assigned templates.",
          metrics,
        );
      return finish(
        "planning failed",
        "Inspect the comparison log. The reserved session was counted.",
        metrics,
      );
    }
  } finally {
    book.release(token);
  }
}

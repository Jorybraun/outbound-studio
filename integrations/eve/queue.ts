import type { Ticket } from "./daily-store";
import { z } from "zod";
import { testRewrite } from "./rewrite-probe";
import { revisedGraph, verifyCitation } from "./rewrite-program";
import { targets } from "./recovery-store";
import { testRepair } from "./recovery-probe";
import type { Fault } from "../../app/agents/recovery";
import { randomUUID } from "node:crypto";
import { toolIds } from "../../app/agents/contract";
import type { Book } from "./book";
import { compile, digest } from "./graph";
import { sameWorkflow, stateSchema, type Mission } from "./mission";
import { executeFlow, type Model } from "./operator";
import { assignArm } from "./outcomes";

export const permission = z.union([
  z.literal("mission"),
  z.string().regex(/^[a-f0-9]{64}$/),
]);
export type Permission = {
  scope: string;
  model: Model;
  repair?: boolean;
  rewrite?: boolean;
};
export type Context = {
  config: Mission;
  inputs: string;
  signal?: AbortSignal;
  clock: () => Date;
  current: () => boolean;
};
const day = (d: Date) => d.toISOString().slice(0, 10);
const notes = z
  .array(
    z.strictObject({
      step: z.string(),
      field: z.string(),
      value: z.string().min(1).max(2000),
      called: z.array(z.enum(toolIds)),
    }),
  )
  .min(1)
  .max(32);

// Never take a graph, company, arm or tool list from the planner at dispatch.
// Both operator reads and provider calls require the latest checked input.
function activeRound(book: Book, context: Context) {
  const { config } = context;
  if (book.workspace !== config.workspace || !config.specialistSessions)
    return null;
  const configKey = digest(config);
  function checked() {
    const s = stateSchema.safeParse(book.standing());
    if (!s.success) return null;
    const v = s.data;
    if (
      v.phase !== "observing" ||
      v.paused ||
      v.config !== configKey ||
      v.inputs !== context.inputs ||
      !v.lastCheck ||
      !v.present
    )
      return null;
    const age = context.clock().getTime() - Date.parse(v.lastCheck);
    if (age < 0 || age > 7200000) return null;
    return v;
  }
  const state = checked();
  const trial = state?.trials.at(-1);
  if (!trial?.seal || !context.current()) return null;
  const campaign = trial.id;
  const plan = book.get(campaign);
  const { experiment } = plan;
  const a = compile(plan.baseline);
  const b = compile(plan.candidate);
  const closes =
    Date.parse(experiment.startedAt) + experiment.windowDays * 86400000;
  if (
    plan.workspace !== book.workspace ||
    plan.id !== campaign ||
    trial.seal !== digest(plan) ||
    (config.workflow &&
      (!sameWorkflow(config.workflow, a.graph) ||
        !sameWorkflow(config.workflow, b.graph))) ||
    experiment.experimentId !== campaign ||
    a.revision !== experiment.revisionA ||
    b.revision !== experiment.revisionB ||
    closes <= context.clock().getTime()
  )
    return null;
  const snapshot = book.snapshot(campaign);
  const present = new Set(state!.present);
  const visible = book
    .inspect(campaign, snapshot, context.clock())
    .filter((row) => row.draft && row.arm && present.has(row.companyId));
  const rows = new Map(snapshot.rows.map((row) => [row.id, row]));
  const progress = book.research.progress(campaign);

  function route(item: (typeof visible)[number]) {
    const company = item.companyId;
    const arm = assignArm(campaign, company);
    const selected = arm === "A" ? a : b;
    const row = { ...rows.get(company)!, evidence: item.evidence };
    const agents = item.path
      .map((id) => selected.nodes.get(id)!)
      .filter((n) => n.kind === "agent");
    if (
      item.arm !== arm ||
      agents.some(
        (n) =>
          (n.model !== "workspace/default" &&
            (!config.workflow ||
              (n.model !== config.model &&
                config.model !== "fixture/offline"))) ||
          n.tools.some((tool) => !config.tools.includes(tool)),
      )
    )
      throw Error("Assigned route exceeds the mission permissions.");
    const source = {
      ...snapshot,
      asOf: config.discovery ? state!.lastCheck! : snapshot.asOf,
      rows: [row],
    };
    const expires = Math.min(
      closes,
      Math.min(
        Date.parse(source.asOf),
        ...Object.values(row.evidence).map((e) => Date.parse(e.observedAt)),
      ) +
        config.maxAgeHours * 3600000,
    );
    function current() {
      const s = checked();
      const active = s?.trials.at(-1);
      return (
        !!active &&
        active.id === campaign &&
        active.seal === trial!.seal &&
        !!s?.present?.includes(company) &&
        digest(book.get(campaign)) === active.seal &&
        expires > context.clock().getTime() &&
        book.guard(source).rows[0].evidence.hold.status === "verified" &&
        context.current()
      );
    }
    return {
      arm,
      selected,
      path: config.repairSessions
        ? targets(configKey, campaign, state!.trials.length, agents)
        : [],
      source,
      current,
      agents,
      expires,
      work: {
        company,
        campaign,
        revision: selected.revision,
        sessions: agents.length,
      },
    };
  }
  return { visible, progress, campaign, route };
}

// This local read never invokes a provider. Missing, stale and blocked rows
// cannot be opened by guessing a company ID or using an old campaign.
export function packets(book: Book, context: Context, company?: string) {
  return book.readSnapshot(() => packetSnapshot(book, context, company));
}
type Visible = ReturnType<Book["inspect"]>[number];
const packet = z.strictObject({
  notes,
  draft: z.string(),
  job: z.string(),
  modified: z.string().optional(),
  cited: z
    .array(z.strictObject({ step: z.string(), at: z.iso.datetime() }))
    .max(32)
    .optional(),
});
export function validatedPacket(
  book: Book,
  campaign: string,
  row: Visible,
  selected: ReturnType<typeof compile>,
) {
  if (!row.draft) return;
  const company = row.companyId;
  const saved = packet.safeParse(
    book.research.read(campaign, company, selected.revision),
  );
  if (!saved.success || saved.data.draft !== digest(row.draft)) return;
  const agents = row.path
    .map((id) => selected.nodes.get(id)!)
    .filter((n) => n.kind === "agent");
  const revisions = book.recovery.rewrites.bound(campaign, company);
  const edits = new Map(revisions.map((c) => [c.target.agent, c.edit!]));
  const effective = edits.size
    ? revisedGraph(selected.graph, edits)
    : undefined;
  const data = saved.data;
  if (
    data.modified !== effective?.revision ||
    data.notes.length !== agents.length ||
    edits.size !== (data.cited?.length ?? 0) ||
    data.notes.some((note, i) => {
      const agent = agents[i],
        edit = edits.get(note.step);
      if (
        agent.id !== note.step ||
        agent.output !== note.field ||
        note.called.some((tool) => !agent.tools.includes(tool))
      )
        return true;
      if (!edit) return false;
      const cited = data.cited?.find((r) => r.step === note.step);
      return (
        !cited ||
        !verifyCitation(edit.tool, row, note.called, note.value, cited.at)
      );
    })
  )
    return;
  return {
    job: data.job,
    notes: data.notes,
    ...(effective
      ? {
          modified: effective.revision,
          workflow: effective.graph,
          cited: data.cited,
          edits: revisions.map((r) => ({
            id: r.view.id,
            version: r.version,
            step: r.target.agent,
          })),
        }
      : {}),
  };
}

function packetSnapshot(book: Book, context: Context, company?: string) {
  const round = activeRound(book, context);
  if (!round) return { state: "unavailable" };
  const completed = round.visible.filter(
    (row) => round.progress.get(row.companyId)?.state === "completed",
  );
  if (!company) {
    const ready = completed
      .filter((row) => {
        const { expires, selected } = round.route(row);
        return (
          expires > context.clock().getTime() &&
          !!validatedPacket(book, round.campaign, row, selected)
        );
      })
      .map(({ companyId, arm }) => ({ companyId, arm }));
    if (!context.current()) return { state: "unavailable" };
    return { state: "index", campaign: round.campaign, ready };
  }
  const row = completed.find((row) => row.companyId === company);
  if (!row) return { state: "unavailable" };
  const { selected, current } = round.route(row);
  const result = validatedPacket(book, round.campaign, row, selected);
  if (!result || !current()) return { state: "unavailable" };
  return {
    state: "manual review",
    campaign: round.campaign,
    revision: selected.revision,
    ...result,
    ...row,
  };
}

// A director sees totals and the most expensive affordable path. It cannot
// receive a company list, draft, identity, individual assignment or tool output.
export function dailyLoad(book: Book, context: Context) {
  const round = activeRound(book, context),
    budget = context.config.specialistSessions;
  if (!round || !budget) return;
  const now = context.clock();
  const usage = book.research.usage(day(now));
  const remaining = Math.min(
    budget.daily - usage.usedToday,
    budget.total - usage.used,
  );
  let waiting = 0,
    expensive = 0,
    affordable = 0;
  const attempted = { A: 0, B: 0 };
  for (const company of round.progress.keys())
    attempted[assignArm(round.campaign, company)]++;
  for (const row of round.visible) {
    if (round.progress.has(row.companyId)) continue;
    const { work, expires } = round.route(row);
    if (!work.sessions || expires <= now.getTime()) continue;
    waiting++;
    if (work.sessions > remaining) continue;
    expensive = Math.max(expensive, work.sessions);
    affordable++;
  }
  const capacity =
    expensive && usage.errors < 3
      ? Math.min(affordable, Math.floor(remaining / expensive))
      : 0;
  return {
    campaign: round.campaign,
    capacity,
    waiting,
    attempted,
    remaining,
    failuresToday: usage.errors,
  };
}

export async function dispatchOne(
  book: Book,
  context: Context,
  grant: Permission,
  ticket?: Ticket,
) {
  const { config } = context;
  const budget = config.specialistSessions;
  const { model, scope } = grant;
  const allowed =
    typeof model === "string"
      ? model === config.model &&
        !["fixture/offline", "workspace/default"].includes(model)
      : config.model === "fixture/offline" && !!model;
  if (!budget || !allowed || !permission.safeParse(scope).success)
    return { state: "disabled", more: false };
  const round = activeRound(book, context);
  if (!round || (scope !== "mission" && scope !== round.campaign))
    return { state: "unavailable", more: false };

  const directed = !!config.directorSessions;
  const authorized = (claim = false) =>
    !directed ||
    (!!ticket &&
      ticket.campaign === round.campaign &&
      scope === "mission" &&
      book.daily.valid(ticket, context.clock().toISOString(), claim));
  if (!authorized(true)) return { state: "daily plan required", more: false };
  if (directed && ticket?.order === "balanced") {
    // Prioritize the arm with less research relative to its assigned size.
    // Stable ordering within an arm preserves the queue and the original assignment.
    const counts = { A: 0, B: 0 },
      total = { A: 0, B: 0 };
    for (const id of book.get(round.campaign).experiment.companyIds) {
      const arm = assignArm(round.campaign, id);
      total[arm]++;
      if (round.progress.has(id)) counts[arm]++;
    }
    const delta = counts.A * total.B - counts.B * total.A;
    if (delta) {
      const first = delta > 0 ? "B" : "A";
      round.visible.sort(
        (a, b) => Number(b.arm === first) - Number(a.arm === first),
      );
    }
  }
  let limited: "mission limit" | "daily limit" | "isolated" | undefined;
  const maintenance = !!config.repairSessions && !config.workflow;
  const granted = maintenance && scope === "mission" && grant.repair === true;
  const editGrant =
    granted && !!config.rewriteSessions && grant.rewrite === true;
  const waiting = new Set<string>();
  const usage = book.research.usage(day(context.clock()));
  for (const row of round.visible) {
    if (round.progress.has(row.companyId)) continue;
    const {
      selected,
      source,
      current: fresh,
      work,
      expires,
      agents,
      path,
    } = round.route(row);
    if (!work.sessions || expires <= context.clock().getTime()) continue;
    if (work.sessions + usage.used > budget.total) {
      limited ??= "mission limit";
      continue;
    }
    if (work.sessions + usage.usedToday > budget.daily) {
      limited = "daily limit";
      continue;
    }
    if (path.some((t) => waiting.has(t.key))) continue;
    const route = maintenance ? book.recovery.route(path) : undefined;
    if (
      route?.blocked ||
      (route?.rules.size && !granted) ||
      (route?.edits.size && !editGrant)
    ) {
      limited ??= "isolated";
      if (editGrant && route?.editable) {
        const result = await testRewrite(
          book,
          context,
          route.editable,
          selected.graph,
          agents,
          model,
          () => fresh() && route.prerequisites(),
        );
        if (result) return { state: "rewrite " + result, more: true };
      }
      if (granted && route?.pending && (!route.edits.size || editGrant)) {
        const result = await testRepair(
          book,
          context,
          route.pending,
          agents,
          model,
          () => fresh() && route.prerequisites(),
        );
        if (result) return { state: "repair " + result, more: true };
      }
      const key =
        route?.blocked ??
        (!granted ? route?.restricted : undefined) ??
        route?.deployed[0]?.target.key;
      if (key) waiting.add(key);
      continue;
    }
    const executing = route?.edits.size
      ? revisedGraph(selected.graph, route.edits)
      : selected;
    const modified = route?.edits.size ? executing.revision : undefined;
    const current = () =>
      fresh() && authorized() && (!route || route.current());
    const date = day(context.clock());
    const claim = book.research.reserve(
      work,
      date,
      budget,
      () => current() && authorized(true),
      route?.bind,
    );
    if (typeof claim === "string")
      return { state: claim, more: claim === "busy" || claim === "changed" };

    const job = randomUUID();
    const lost = new AbortController();
    const signal = AbortSignal.any([
      lost.signal,
      AbortSignal.timeout(240000),
      ...(context.signal ? [context.signal] : []),
    ]);
    const valid = () =>
      !signal.aborted && date === day(context.clock()) && current();
    const check = () => {
      if (!book.research.active(claim) || !valid())
        throw Error("Research authorization changed.");
    };
    book.note(job, "research reserved", {
      campaign: work.campaign,
      revision: work.revision,
      modified,
      sessions: work.sessions,
    });
    const guard = setInterval(() => {
      try {
        check();
      } catch {
        lost.abort();
      }
    }, 1500);
    let result: object | null = null;
    let failure: { step: string; cause: Fault } | undefined;
    try {
      check();
      const run = await executeFlow(
        book,
        executing.graph,
        source,
        work.company,
        model,
        {
          check,
          job,
          signal,
          rules: route?.rules,
          edits: route?.edits,
          failed: (step, cause) => {
            failure = { step, cause };
          },
        },
      );
      if (
        run.decision.status === "review" &&
        run.decision.draft &&
        run.revision === executing.revision &&
        run.notes.length === work.sessions &&
        digest(run.decision.draft) === digest(row.draft)
      )
        result = {
          notes: notes.parse(run.notes),
          draft: digest(row.draft),
          modified,
          cited: route?.edits.size
            ? [...route.edits].map(([step, edit]) => ({
                step,
                at: source.rows[0].evidence[
                  edit.tool === "team_owner" ? "owner" : "live"
                ].observedAt,
              }))
            : undefined,
          job,
        };
    } catch {
      // Provider text and private inputs are never included in the work log.
    } finally {
      clearInterval(guard);
    }
    const outcome = book.research.settle(claim, result, valid, (state) =>
      route?.finish(state, context.clock().toISOString(), failure),
    );
    book.note(job, "research " + outcome, {
      at: context.clock().toISOString(),
      campaign: work.campaign,
      revision: work.revision,
      next:
        outcome === "completed"
          ? "Review evidence, agent notes and exact copy."
          : "Investigate the interrupted or failed job. No automatic replay.",
    });
    return { state: outcome, more: true, job };
  }
  return { state: limited ?? "drained", more: false };
}

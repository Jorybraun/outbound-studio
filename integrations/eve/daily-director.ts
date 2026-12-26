import { createAgent } from "eve/experimental/agent";
import { calls } from "eve/events";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { choiceSchema, type Choice, type Day } from "../../app/agents/daily";
import type { Book } from "./book";
import { digest } from "./graph";
import { stateSchema, workContext } from "./mission";
import type { Model } from "./operator";
import { dailyLoad, type Context, type Permission } from "./queue";
import { runBounded, closeBounded } from "./queue-runtime";
import { withProbe } from "./recovery-probe";

const requirements = {
  version: "studio.daily/v1",
  objective:
    "Improve qualified conversations per assigned company without increasing harm. Research is preparation only. Never count a draft or research packet as a contact or a response.",
  limit:
    "One plan per UTC day per experiment. Choose no more than capacity. Any started company counts, including failed and interrupted work. Never contact anyone or change evidence, permissions, drafts, assignments, budgets or evaluation.",
  options:
    "balanced prioritizes the arm with lower research coverage. assigned keeps original order. Use reason coverage for balanced, backlog for assigned, or quality for a smaller sample. For a serious risk choose wait with target 0 and reason risk.",
  review:
    "Keep evidence checks and human review. A prior experiment lesson applies only while retained. Inspect adverse events, previous failures, workload and remaining sessions before deciding.",
};
async function decide(
  model: Model,
  work: object,
  history: object,
  capacity: number,
  signal: AbortSignal,
  check: () => void,
) {
  const invalid = new AbortController();
  const bounded = AbortSignal.any([signal, invalid.signal]);
  let stage = 0;
  let choice: Choice | undefined;
  const gate = (expected: number) => {
    check();
    if (stage !== expected) {
      invalid.abort();
      throw Error("Unapproved daily plan sequence.");
    }
    stage++;
  };
  const runtime = createAgent({
    model,
    defaultTools: false,
    instructions:
      "You direct today's outbound research. Call inspect_day and then read_history exactly once each. Use set_plan once, or decline. Decide based only on supplied evidence. Never propose individual companies, commands or messages.",
    tools: {
      inspect_day: defineTool({
        description:
          "Read operating requirements, aggregate evidence, holds, open experiment and current capacity.",
        inputSchema: z.strictObject({}),
        execute() {
          gate(0);
          return { requirements, work };
        },
      }),
      read_history: defineTool({
        description:
          "Inspect recent operation receipts, prior day totals and retained experiment outcomes.",
        inputSchema: z.strictObject({}),
        execute() {
          gate(1);
          return history;
        },
      }),
      set_plan: defineTool({
        description:
          "Set one bounded research attempt target and ordering preference for this UTC day.",
        inputSchema: choiceSchema,
        execute(input) {
          gate(2);
          if (input.target > capacity) {
            invalid.abort();
            return { accepted: false };
          }
          choice = input;
          return { recorded: true };
        },
      }),
    },
    limits: {
      sessionUsage: {
        limit: ({ total }) =>
          total.inputTokens >= 18000 || total.outputTokens >= 850,
        onExceed: "fail",
      },
    },
  });
  try {
    const run = await runBounded(
      runtime,
      "Set today's research plan.",
      bounded,
    );
    const trace = calls((await runtime.session(run.sessionId).snapshot()).view);
    const names = ["inspect_day", "read_history", "set_plan"];
    if (
      !bounded.aborted &&
      run.status === "completed" &&
      stage === 3 &&
      trace.length === 3 &&
      trace.every((c, i) => c.name === names[i] && c.state === "completed")
    )
      return choice;
  } finally {
    await closeBounded(runtime, bounded);
  }
}

const approved = (model: Model | undefined, pinned: string) =>
  !!model &&
  (typeof model === "string"
    ? model === pinned &&
      !["fixture/offline", "workspace/default"].includes(model)
    : pinned === "fixture/offline");

export async function directDay(
  book: Book,
  ctx: Context,
  model?: Model,
  specialists?: Permission,
) {
  const { config } = ctx;
  const budget = config.directorSessions;
  if (!budget || book.workspace !== config.workspace) return;
  const store = book.daily;
  const state = stateSchema.parse(book.standing());
  const stamp = state.lastCheck;
  if (!stamp || state.config !== digest(config) || state.inputs !== ctx.inputs)
    return;
  const trial = state.trials.at(-1);
  if (state.phase !== "observing" || !trial?.seal || state.paused) {
    store.unavailable(
      stamp,
      !!trial && !!trial.learned && state.phase !== "lesson revoked",
    );
    return;
  }
  const load = dailyLoad(book, ctx);
  if (!load || load.campaign !== trial.id) return;
  const allowed =
    approved(model, config.model) &&
    approved(specialists?.model, config.model) &&
    specialists?.scope === "mission";
  const now = () => ctx.clock().toISOString();
  const result = book.outcome(trial.id, stamp);
  const fresh = () => {
    const s = stateSchema.safeParse(book.standing()).data;
    const at = now();
    return (
      !!s &&
      s.phase === "observing" &&
      !s.paused &&
      !!s.lastCheck &&
      s.lastCheck >= stamp &&
      s.lastCheck.slice(0, 10) === stamp.slice(0, 10) &&
      s.trials.at(-1)?.id === trial.id &&
      digest(s.present) === digest(state.present) &&
      s.sourceDeadline === state.sourceDeadline &&
      s.config === state.config &&
      s.inputs === ctx.inputs &&
      s.trials.at(-1)?.seal === trial.seal &&
      at >= stamp &&
      Date.parse(at) - Date.parse(stamp) < 7200000 &&
      at.slice(0, 10) === stamp.slice(0, 10) &&
      at < result.closesAt &&
      (!s.sourceDeadline || at < s.sourceDeadline) &&
      !ctx.signal?.aborted &&
      ctx.current()
    );
  };
  const past = state.trials.slice(0, -1).filter((t) => t.learned);
  const lesson: Day["lesson"] =
    past.at(-1)?.selected ?? (past.length ? "retained" : "none");
  const round = state.trials.length;
  const lease = store.begin(
    {
      campaign: trial.id,
      capacity: load.capacity,
      waiting: load.waiting,
      round,
      lesson,
    },
    stamp,
    budget,
    allowed,
    fresh,
  );
  if (lease && model) {
    const { campaign, ...demand } = load;
    const work = {
      ...demand,
      day: stamp.slice(0, 10),
      round,
      closesAt: result.closesAt,
      lesson,
      research: config.specialistSessions,
      allowance: { ...budget, ...store.usage(stamp) },
      current: result.arms,
      ...(result.audiences ? { audiences: result.audiences } : {}),
      source: state.discovery,
      recovery: state.repairSessions
        ? book.recovery
            .summary(state.repairSessions, stamp)
            .cases.slice(0, 8)
            .map(({ cause, successes, state, step }) => ({
              cause,
              successes,
              state,
              step,
            }))
        : undefined,
    };
    const history = {
      actions: workContext(book),
      days: store
        .history()
        .filter((d) => d.day !== stamp.slice(0, 10) || d.round !== round)
        .map(({ events, ...d }) => d),
      outcomes: past.slice(-6).map((t) => {
        const r = book.outcome(t.id, stamp);
        return {
          decision: r.decision,
          arms: r.arms,
          ...(r.audiences ? { audiences: r.audiences } : {}),
          retained: t.selected ?? "control",
          closed: r.closesAt,
        };
      }),
    };
    const current = () => fresh() && store.owns(lease, now());
    await withProbe<Choice | undefined>(
      ctx,
      current,
      (signal, check) =>
        decide(model, work, history, load.capacity, signal, check),
      (valid, choice) => store.settle(lease, now(), valid, choice),
    );
  }
  if (!allowed || !fresh()) return;
  return store.ticket(trial.id, now());
}

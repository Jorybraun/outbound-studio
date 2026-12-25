import { createAgent } from "eve/experimental/agent";
import { calls } from "eve/events";
import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  stricter,
  type Fault,
  type Rule,
  type Incident,
} from "../../app/agents/recovery";
import type { Specialist } from "../../app/agents/contract";
import type { Edit } from "./rewrite-program";
import { examples } from "./graph";
import type { Model } from "./operator";
import type { Book } from "./book";
import type { Context } from "./queue";
import { requirements, type Target, type Proposed } from "./recovery-store";
import { runBounded, closeBounded } from "./queue-runtime";
import { bindSpecialist, runSpecialist } from "./specialist";

async function choose(
  model: Model,
  incident: Incident,
  prior: Incident[],
  signal: AbortSignal,
) {
  const choice = z.union([stricter, z.literal("decline")]);
  const selected: z.infer<typeof choice>[] = [];
  const runtime = createAgent({
    model,
    defaultTools: false,
    instructions:
      "Diagnose one specialist response failure. Read the incident, scoped history and response contract. Select one stricter rule or decline. Never repeat a failed rule. No editing instructions, tool changes, external actions or success claims.",
    tools: {
      propose_rule: defineTool({
        description:
          "Choose brief (600 characters), one fact (300 characters) or decline. Both rules require evidence tool use when available. The host owns testing, application and rollback.",
        inputSchema: z.strictObject({ rule: choice }),
        execute({ rule }) {
          signal.throwIfAborted();
          selected.push(rule);
          return { recorded: true };
        },
      }),
    },
    limits: {
      sessionUsage: {
        limit: ({ total }) =>
          total.inputTokens >= 12000 || total.outputTokens >= 1000,
        onExceed: "fail",
      },
    },
  });
  try {
    const result = await runBounded(
      runtime,
      JSON.stringify({ requirements, incident, prior }),
      signal,
    );
    const { view } = await runtime.session(result.sessionId).snapshot();
    const invocations = calls(view);
    const rule = selected[0];
    if (
      result.status !== "completed" ||
      invocations.length !== 1 ||
      invocations[0].name !== "propose_rule" ||
      invocations[0].state !== "completed" ||
      selected.length !== 1 ||
      rule === "decline" ||
      prior.some(
        (c) =>
          c.rule === rule &&
          ["rolled back", "blocked", "stopped"].includes(c.state),
      )
    )
      return;
    return rule;
  } finally {
    await closeBounded(runtime, signal);
  }
}

// Each pair uses the identical synthetic company, step and synthetic prior.
// A host check supplies the verdict. The author never gets a company or a reply.
async function compare(
  model: Model,
  caseView: Incident,
  history: Incident[],
  agent: Specialist,
  previous: Specialist | undefined,
  signal: AbortSignal,
  check: () => void,
) {
  const result: Proposed = { rule: "none", reproduced: 0, passed: 0 };
  check();
  const rule = await choose(model, caseView, history, signal);
  if (!rule) return result;
  result.rule = rule;
  return {
    ...result,
    ...(await pairedChecks(
      model,
      caseView.cause,
      { agent },
      { agent, rule },
      previous,
      signal,
      check,
    )),
  };
}
type Variant = { agent: Specialist; rule?: Rule; proof?: Edit["tool"] };
export async function pairedChecks(
  model: Model,
  expected: Fault,
  before: Variant,
  after: Variant,
  previous: Specialist | undefined,
  signal: AbortSignal,
  check: () => void,
) {
  const result = { reproduced: 0, passed: 0 };
  const sample = examples()
    .rows.filter(
      (r) =>
        r.owner &&
        Object.values(r.evidence).every((e) => e.status === "verified"),
    )
    .slice(0, 2);
  for (const [i, row] of sample.entries()) {
    const prior = previous
      ? {
          field: previous.output,
          value: i
            ? "The hiring team needs confirmation."
            : "Confirm the opening with a dated source.",
        }
      : null;
    async function test({ agent, rule, proof }: Variant) {
      check();
      let cause: Fault | undefined;
      try {
        await runSpecialist(agent, row, prior, {
          model,
          signal,
          rule,
          proof,
          onEvent: (e) => {
            check();
            cause = e.cause;
          },
        });
        check();
        return "passed";
      } catch {
        check();
        return cause ?? "runtime";
      }
    }
    if ((await test(before)) !== expected) return result;
    result.reproduced++;
    if ((await test(after)) !== "passed") return result;
    result.passed++;
  }
  return result;
}

export async function testRepair(
  book: Book,
  ctx: Context,
  target: Target & { view: Incident },
  agents: Specialist[],
  model: Model,
  current: () => boolean,
) {
  const budget = ctx.config.repairSessions;
  if (
    !budget ||
    ctx.config.workflow ||
    (typeof model === "string"
      ? model !== ctx.config.model ||
        ["fixture/offline", "workspace/default"].includes(model)
      : ctx.config.model !== "fixture/offline")
  )
    return;
  const at = () => ctx.clock().toISOString();
  const { key, step } = target;
  const store = book.recovery;
  const lease = store.reserve(key, budget, at(), current);
  if (!lease) return;
  return withProbe(
    ctx,
    () => current() && store.owns(key, lease, at()),
    (signal, check) =>
      compare(
        model,
        target.view,
        store.prior(target),
        bindSpecialist(agents[step - 1], model),
        agents[step - 2],
        signal,
        check,
      ),
    (valid, result) => store.settle(key, lease, at(), valid, result),
  );
}

export async function withProbe<T>(
  ctx: Context,
  current: () => boolean,
  perform: (signal: AbortSignal, check: () => void) => Promise<T>,
  settle: (valid: () => boolean, result?: T) => string,
) {
  const lost = new AbortController();
  const signal = AbortSignal.any([
    lost.signal,
    AbortSignal.timeout(240000),
    ...(ctx.signal ? [ctx.signal] : []),
  ]);
  const valid = () => !signal.aborted && current();
  function check() {
    if (!valid()) throw Error("Repair interrupted.");
  }
  const timer = setInterval(() => {
    try {
      check();
    } catch {
      lost.abort();
    }
  }, 1500);
  let result: T | undefined;
  try {
    check();
    result = await perform(signal, check);
  } catch {
    // Keep the full reservation on interruption and discard provider details.
  } finally {
    clearInterval(timer);
  }
  return settle(valid, result);
}

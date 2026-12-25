import { createAgent } from "eve/experimental/agent";
import { calls } from "eve/events";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { program, type Factory } from "../../app/agents/factory";
import type { Book } from "./book";
import { baseline, evaluate, examples, requirements } from "./factory-compiler";
import {
  discardReview,
  pinnedBase,
  projectRoot,
  stageReview,
  type Review,
} from "./factory-git";
import { digest } from "./graph";
import { stateSchema } from "./mission";
import type { Model } from "./operator";
import type { Context } from "./queue";
import { closeBounded, runBounded } from "./queue-runtime";
import { withProbe } from "./recovery-probe";

export type Maintenance = { model: Model; project?: string };

async function author(
  book: Book,
  model: Model,
  incident: Factory,
  attempts: Factory["proposals"],
  signal: AbortSignal,
  check: () => void,
) {
  const policy = baseline();
  const stop = new AbortController();
  const bounded = AbortSignal.any([signal, stop.signal]);
  let inspected = false,
    invalid = false;
  let selected: Factory["proposals"][number] | undefined;
  const reject = () => {
    invalid = true;
    stop.abort();
    return {
      rejected: true,
      reason: "Unapproved repair sequence. End this attempt.",
    };
  };
  const runtime = createAgent({
    model,
    defaultTools: false,
    instructions: [
      "Inspect the recurring incident once. Use only the registered tools and the fixed software requirements.",
      "Design a replacement sequence for the pure title function. Each words step collapses punctuation other than keep to one space.",
      "Use test_policy for up to three unique proposals. Respect earlier failures. Use select_patch once for a passing revision or decline.",
      "The host verifies all changes independently. Never request contacts, paths, shell access, additional permissions or delivery.",
    ].join(" "),
    tools: {
      inspect_incident: defineTool({
        description:
          "Read the current policy, scope, incident history and fictional test examples.",
        inputSchema: z.strictObject({}),
        execute() {
          check();
          if (invalid || inspected) return reject();
          inspected = true;
          const logs = book
            .history(80)
            .filter((e) =>
              [
                "mission check",
                "software watching",
                "software isolated",
                "software testing",
                "software blocked",
                "software resolved",
              ].includes(e.action),
            )
            .slice(0, 15)
            .map(({ seq, at, action }) => ({ seq, at, action }));
          return {
            requirements,
            source: policy.source,
            incident,
            logs,
            examples,
          };
        },
      }),
      test_policy: defineTool({
        description:
          "Test a new sequence against the independent suite. No file edits.",
        inputSchema: z.strictObject({ steps: program }),
        execute({ steps }) {
          check();
          if (invalid || !inspected || selected || attempts.length >= 3)
            return reject();
          const test = evaluate(steps);
          if (
            test.revision === policy.revision ||
            [...attempts, ...incident.proposals].some(
              (p) => p.revision === test.revision,
            )
          )
            return reject();
          attempts.push(test);
          return {
            revision: test.revision,
            failed: test.failed,
            checks: incident.checks,
          };
        },
      }),
      select_patch: defineTool({
        description:
          "Select one passing revision for isolated verification and human review.",
        inputSchema: z.strictObject({
          revision: z.string().regex(/^[0-9a-f]{10}$/),
        }),
        execute({ revision }) {
          check();
          const tested = [...attempts, ...incident.proposals].find(
            (p) => p.revision === revision,
          );
          if (
            invalid ||
            !inspected ||
            selected ||
            !tested ||
            tested.failed ||
            evaluate(tested.program).failed
          )
            return reject();
          selected = tested;
          return { selected: revision };
        },
      }),
    },
    limits: {
      sessionUsage: {
        limit: ({ total }) =>
          total.inputTokens >= 24000 || total.outputTokens >= 2200,
        onExceed: "fail",
      },
    },
  });
  try {
    const run = await runBounded(
      runtime,
      "Investigate and repair this isolated title matching incident.",
      bounded,
    );
    const trace = calls((await runtime.session(run.sessionId).snapshot()).view);
    const expected = [
      "inspect_incident",
      ...attempts.map(() => "test_policy"),
      "select_patch",
    ];
    if (
      run.status !== "completed" ||
      invalid ||
      !selected ||
      trace.length !== expected.length ||
      trace.some(
        (call, i) => call.state !== "completed" || call.name !== expected[i],
      )
    )
      return;
    return selected.program;
  } finally {
    await closeBounded(runtime, bounded);
  }
}

export async function maintain(
  book: Book,
  ctx: Context,
  { model, project = projectRoot }: Maintenance,
) {
  const { config } = ctx;
  if (
    !config.factorySessions ||
    !config.discovery ||
    config.workspace !== book.workspace ||
    (typeof model === "string"
      ? model !== config.model ||
        ["fixture/offline", "workspace/default"].includes(model)
      : config.model !== "fixture/offline")
  )
    return;
  const at = () => ctx.clock().toISOString();
  const store = book.factory;
  const incident = store.summary(at());
  if (
    !incident ||
    !["blocked", "isolated"].includes(incident.state) ||
    incident.usedToday >= incident.daily ||
    incident.used >= incident.total ||
    incident.attempts >= 3
  )
    return;
  const stamp = stateSchema.safeParse(book.standing()).data?.lastCheck;
  if (!stamp) return;
  const key = digest(config);
  const fresh = () => {
    const s = stateSchema.safeParse(book.standing()).data;
    const age = Date.parse(at()) - Date.parse(stamp);
    return (
      !!s &&
      !s.paused &&
      !!s.discovery?.healthy &&
      s.discovery.titleConflicts === incident.affected &&
      [
        "observing",
        "ready",
        "needs companies",
        "budget reached",
        "retry scheduled",
        "planning failed",
      ].includes(s.phase) &&
      s.inputs === ctx.inputs &&
      s.config === key &&
      s.lastCheck === stamp &&
      age >= 0 &&
      age < 7200000 &&
      stamp.slice(0, 10) === at().slice(0, 10) &&
      !ctx.signal?.aborted &&
      ctx.current()
    );
  };
  if (!fresh()) return;
  let base: string;
  try {
    if (
      digest([requirements, key, baseline().source]).slice(0, 10) !==
      incident.id
    )
      return;
    base = pinnedBase(project);
  } catch {
    return "base unavailable";
  }
  const lease = store.reserve(incident.id, stamp, fresh);
  if (!lease) return;
  const current = () => fresh() && store.owns(incident.id, lease, at());
  const proposals: Factory["proposals"] = [];
  let review: Review | undefined;
  let accepted = false;
  try {
    return await withProbe<Review>(
      ctx,
      current,
      async (signal, check) => {
        const steps = await author(
          book,
          model,
          incident,
          proposals,
          signal,
          check,
        );
        check();
        if (!steps) throw Error("No passing change selected.");
        review = stageReview(project, base, incident.id, steps, () => {
          check();
          return true;
        });
        check();
        return review;
      },
      (valid, result) => {
        const state = store.settle(
          incident.id,
          lease,
          at(),
          valid,
          proposals,
          result,
        );
        accepted = state === "review";
        return state;
      },
    );
  } finally {
    if (review && !accepted) discardReview(project, review);
  }
}

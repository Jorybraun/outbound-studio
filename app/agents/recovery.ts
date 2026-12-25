import { z } from "zod";
import { rewrites } from "./rewrite";

// Only bounded counts, statuses and opaque keys cross the work-log boundary.
export const fault = z.enum(["long", "empty", "tool", "runtime"]);
export const stricter = z.enum(["brief", "one fact"]);
export const repairState = z.enum([
  "isolated",
  "testing",
  "trial",
  "active",
  "blocked",
  "rolled back",
  "stopped",
]);
const reason = z.enum([
  "waiting",
  "testing",
  "verified",
  "regression",
  "inconclusive",
  "interrupted",
  "unsupported",
  "operator",
]);
const key = z.string().regex(/^[0-9a-f]{10}$/);
const quota = z.int().nonnegative().max(1_000_000);
const event = z.strictObject({
  id: key,
  at: z.iso.datetime(),
  state: repairState,
});
export const incident = event
  .extend({
    round: z.int().min(1).max(100),
    step: z.int().min(1).max(32),
    cause: fault,
    rule: z.union([stricter, z.literal("none")]),
    reason,
    reproduced: z.int().min(0).max(2),
    passed: z.int().min(0).max(2),
    successes: quota,
  })
  .refine((c) => {
    const repairable = c.cause === "long" || c.cause === "empty";
    const verified = c.rule !== "none" && c.passed === 2 && c.reproduced === 2;
    const before =
      c.rule === "none" && !c.reproduced && !c.passed && !c.successes;
    if (
      (c.successes && !verified) ||
      c.passed > c.reproduced ||
      (c.rule === "none" && !before)
    )
      return false;
    switch (c.state) {
      case "isolated":
        return before && repairable && c.reason === "waiting";
      case "testing":
        return before && repairable && c.reason === "testing";
      case "trial":
        return (
          verified && repairable && !c.successes && c.reason === "verified"
        );
      case "active":
        return (
          verified && repairable && !!c.successes && c.reason === "verified"
        );
      case "rolled back":
        return (
          verified &&
          repairable &&
          ["regression", "interrupted"].includes(c.reason)
        );
      case "blocked":
        return c.reason === "unsupported"
          ? !repairable && before
          : !c.successes &&
              !verified &&
              repairable &&
              ["interrupted", "inconclusive"].includes(c.reason);
      case "stopped":
        return c.reason === "operator";
    }
  });
export const recoverySchema = z
  .strictObject({
    daily: quota,
    total: quota,
    used: quota,
    usedToday: quota,
    rewrites: rewrites.optional(),
    cases: z.array(incident).max(40),
    events: z.array(event).max(240),
  })
  .refine((r) => {
    if (
      r.daily < 5 ||
      r.daily > r.total ||
      r.used > r.total ||
      r.usedToday > r.used ||
      r.usedToday > r.daily ||
      r.used % 5 ||
      r.usedToday % 5 ||
      new Set(r.cases.map((c) => c.id)).size !== r.cases.length
    )
      return false;
    for (const edit of r.rewrites?.cases ?? []) {
      const c = r.cases.find((v) => v.id === edit.id);
      if (
        !c ||
        (c.cause !== "long" && c.cause !== "empty") ||
        c.rule === "none"
      )
        return false;
      if (
        c.state === "stopped"
          ? edit.state !== "stopped"
          : !(
              (c.state === "rolled back" && c.reason === "regression") ||
              (c.state === "blocked" && c.reason === "inconclusive")
            )
      )
        return false;
    }
    let tests = 0;
    const transitions: Record<string, string[]> = {
      start: ["isolated", "blocked"],
      isolated: ["testing", "stopped"],
      testing: ["trial", "blocked", "stopped"],
      trial: ["active", "rolled back", "stopped"],
      active: ["rolled back", "stopped"],
      blocked: ["stopped"],
      "rolled back": ["stopped"],
    };
    for (const c of r.cases) {
      const history = r.events.filter((e) => e.id === c.id);
      let state = "start";
      for (const e of history) {
        if (!transitions[state]?.includes(e.state)) return false;
        if (e.state === "testing") tests++;
        state = e.state;
      }
      if (
        state !== c.state ||
        history.at(-1)?.at !== c.at ||
        (c.state === "blocked" &&
          (history.length === 1) !== (c.reason === "unsupported")) ||
        !!c.successes !== history.some((e) => e.state === "active")
      )
        return false;
    }
    return (
      r.events.every((e) => r.cases.some((c) => c.id === e.id)) &&
      tests * 5 <= r.used
    );
  });
export type Recovery = z.infer<typeof recoverySchema>;
export type Incident = z.infer<typeof incident>;
export type Rule = z.infer<typeof stricter>;
export type Fault = z.infer<typeof fault>;

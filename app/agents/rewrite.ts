import type { Specialist } from "./contract";
import { z } from "zod";

const key = z.string().regex(/^[0-9a-f]{10}$/);
export const sourceTool = z.enum(["team_owner", "role_source"]);
const count = z.int().nonnegative().max(1_000_000);
export const rewrite = z
  .strictObject({
    id: key,
    at: z.iso.datetime(),
    state: z.enum([
      "testing",
      "trial",
      "active",
      "blocked",
      "rolled back",
      "stopped",
    ]),
    reason: z.enum([
      "testing",
      "verified",
      "inconclusive",
      "interrupted",
      "regression",
      "operator",
    ]),
    revision: key.optional(),
    tool: sourceTool.optional(),
    reproduced: z.int().min(0).max(2),
    passed: z.int().min(0).max(2),
    successes: count,
  })
  .refine((c) => {
    const verified = !!c.revision && c.passed === 2 && c.reproduced === 2;
    if (
      !!c.revision !== !!c.tool ||
      c.passed > c.reproduced ||
      (!c.revision && c.reproduced) ||
      (c.successes && !verified)
    )
      return false;
    switch (c.state) {
      case "testing":
        return !c.revision && c.reason === "testing";
      case "trial":
        return verified && !c.successes && c.reason === "verified";
      case "active":
        return verified && c.successes > 0 && c.reason === "verified";
      case "blocked":
        return !verified && ["inconclusive", "interrupted"].includes(c.reason);
      case "rolled back":
        return verified && ["regression", "interrupted"].includes(c.reason);
      case "stopped":
        return c.reason === "operator";
    }
  });
export type Rewrite = z.infer<typeof rewrite>;
export const rewrites = z
  .strictObject({
    daily: count,
    total: count,
    used: count,
    usedToday: count,
    cases: z.array(rewrite).max(40),
  })
  .refine(
    (r) =>
      r.daily >= 5 &&
      r.total >= r.daily &&
      r.used <= r.total &&
      r.usedToday <= r.daily &&
      r.usedToday <= r.used &&
      r.used % 5 === 0 &&
      r.usedToday % 5 === 0 &&
      r.cases.length * 5 <= r.used &&
      new Set(r.cases.map((c) => c.id)).size === r.cases.length,
  );

// The new purpose is data. Nothing written by the author is evaluated as host
// code or granted a new path, selector or capability.
export const editSchema = z.strictObject({
  instruction: z
    .string()
    .trim()
    .min(12)
    .max(420)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  tool: sourceTool,
});
export type Edit = z.infer<typeof editSchema>;
export const editContract = {
  version: "studio.evidence-edit/v1",
  aim: "Preserve this step's job. Add one specific instruction for a concise finding grounded in a dated source.",
  access:
    "Select a dated evidence tool already assigned to the step. No new tools or changes to models, prior fields, permission, copy or review.",
  acceptance:
    "Reproduce the original response fault twice. For both changes require the exact verified field, source and observation time from the required tool. Then try one new eligible company.",
  stop: "An operator stop, changed authorization, missing evidence or later failure cannot release any affected packet.",
} as const;
export const eligibleTools = (a: Specialist) =>
  a.tools.filter((t) => t === "team_owner" || t === "role_source");

export function amend(agent: Specialist, input: Edit): Specialist {
  const edit = editSchema.parse(input);
  if (!eligibleTools(agent).includes(edit.tool))
    throw Error("Missing evidence permission.");
  return {
    ...agent,
    purpose: [
      agent.purpose,
      edit.instruction,
      "Call " +
        edit.tool +
        ". Return only JSON with finding (one concise observation or uncertainty, up to 260 characters), value (exact " +
        (edit.tool === "team_owner" ? "owner" : "opening") +
        "), source and observedAt copied from that result.",
    ].join(" "),
  };
}

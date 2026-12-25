import { z } from "zod";

const operation = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("unicode"),
    form: z.enum(["NFC", "NFKC", "NFD", "NFKD"]),
  }),
  z.strictObject({ op: z.literal("lowercase") }),
  z.strictObject({ op: z.literal("trim") }),
  z.strictObject({
    op: z.literal("words"),
    keep: z
      .string()
      .max(4)
      .regex(/^[+#&.]*$/)
      .refine((s) => new Set(s).size === s.length),
  }),
  z.strictObject({ op: z.literal("spaces") }),
]);
export const program = z.array(operation).min(1).max(8);
export type Program = z.infer<typeof program>;

// The display and compiler share a closed grammar. Only validated literal
// characters may be copied into a class. No arbitrary source is interpolated.
export function expression(input: Program) {
  return (
    "value" +
    program
      .parse(input)
      .map((step) => {
        switch (step.op) {
          case "unicode":
            return ".normalize(" + JSON.stringify(step.form) + ")";
          case "lowercase":
            return ".toLowerCase()";
          case "trim":
            return ".trim()";
          case "spaces":
            return '.replace(/\\s+/gu, " ")';
          case "words":
            return ".replace(/[^\\p{L}\\p{N}" + step.keep + ']+/gu, " ")';
        }
      })
      .join("")
  );
}
const count = z.int().min(0).max(1_000_000_000);
const ref = z.string().regex(/^[0-9a-f]{10}$/);
const proposal = z.strictObject({ revision: ref, program, failed: count });
export const factorySchema = z
  .strictObject({
    id: ref,
    state: z.enum([
      "watching",
      "isolated",
      "testing",
      "review",
      "blocked",
      "stopped",
      "resolved",
    ]),
    firstAt: z.iso.datetime(),
    lastAt: z.iso.datetime(),
    observations: count.min(1),
    affected: count,
    daily: count.min(1),
    total: count.min(1),
    used: count,
    usedToday: count,
    before: program,
    checks: count.min(1),
    failed: count,
    attempts: count.max(3),
    proposals: z.array(proposal).max(9),
    patch: z
      .strictObject({
        ticket: z.string().regex(/^OS-034-[a-f0-9]{10}$/),
        revision: ref,
        verified: count.min(1),
        reversible: z.literal(true),
      })
      .optional(),
  })
  .refine((c) => {
    if (
      c.used > c.total ||
      c.usedToday > c.used ||
      c.usedToday > c.daily ||
      c.daily > c.total ||
      c.attempts > c.used ||
      c.failed > c.checks ||
      Date.parse(c.firstAt) > Date.parse(c.lastAt) ||
      c.proposals.length > c.attempts * 3 ||
      c.proposals.some((p) => p.failed > c.checks) ||
      new Set(c.proposals.map((p) => p.revision)).size !== c.proposals.length
    )
      return false;
    if (c.state === "review" && (!c.patch || !c.failed)) return false;
    if (
      c.patch &&
      (!["review", "stopped", "resolved"].includes(c.state) ||
        c.patch.verified !== c.checks ||
        c.patch.ticket !== "OS-034-" + c.id ||
        !c.proposals.some(
          (p) => p.revision === c.patch!.revision && p.failed === 0,
        ))
    )
      return false;
    if (
      ["testing", "review"].includes(c.state) &&
      (!c.attempts || c.observations < 2)
    )
      return false;
    return c.state === "resolved" || c.state === "stopped" || c.affected > 0;
  });
export type Factory = z.infer<typeof factorySchema>;

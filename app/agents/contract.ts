import { z } from "zod";
import { hiring } from "../preview/pipeline/sources";
export const evidenceKeys = hiring.checks.filter(
  (r) => !r.optional && r.id !== "approval" && r.id !== "copy",
);
const text = z.string().trim().min(1).max(180);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,70}$/);
export const toolLabels = {
  role_source: "Role evidence",
  team_owner: "Hiring owner",
  company_profile: "Company profile",
};
export const toolIds = [
  "role_source",
  "team_owner",
  "company_profile",
] as const;
export const specialistSchema = z.strictObject({
  kind: z.literal("agent"),
  id,
  name: z.string().trim().min(1).max(52),
  purpose: z.string().trim().min(1).max(1800),
  model: z
    .string()
    .regex(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/)
    .max(100),
  tools: z
    .array(z.enum(toolIds))
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
  output: z.string().trim().min(1).max(40),
  next: id,
});
export type Specialist = z.infer<typeof specialistSchema>;
const node = z.discriminatedUnion("kind", [
  specialistSchema,
  z.strictObject({
    id,
    kind: z.literal("check"),
    rules: z.array(id).min(1).max(20),
    pass: id,
    fail: id,
  }),
  z.strictObject({
    id,
    kind: z.literal("segment"),
    segments: z.array(text).min(1).max(20),
    match: id,
    other: id,
  }),
  z.strictObject({
    id,
    kind: z.literal("draft"),
    subject: text,
    body: z.string().trim().min(1).max(700),
    next: id,
  }),
  z.strictObject({ id, kind: z.literal("review") }),
  z.strictObject({ id, kind: z.literal("stop") }),
]);
export const graphSchema = z.strictObject({
  format: z.literal("studio.outbound/v1"),
  name: text,
  entry: id,
  nodes: z.array(node).min(4).max(32),
});
export type Graph = z.infer<typeof graphSchema>;
export type Node = Graph["nodes"][number];
export const control: Graph = {
  format: "studio.outbound/v1",
  name: "Research and prepare for review",
  entry: "eligibility",
  nodes: [
    ...hiring.initial.slice(0, 5).map(({ rules }, i) => ({
      kind: "check" as const,
      id: i ? "check_" + i : "eligibility",
      rules,
      pass: i === 4 ? "note" : "check_" + (i + 1),
      fail: "stop",
    })),
    {
      id: "note",
      kind: "draft",
      subject: "{{opening}} at {{company}}",
      body: "Hi {{owner}}, I saw the {{opening}} opening at {{company}}. Would a short list of engineers with production deployment experience be useful?",
      next: "review",
    },
    { id: "review", kind: "review" },
    { id: "stop", kind: "stop" },
  ],
};
export function checkGraph(input: unknown) {
  const parsed = graphSchema.safeParse(input);
  if (!parsed.success)
    throw Error("Invalid graph at " + parsed.error.issues[0].path.join("."));
  const graph = parsed.data;
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  if (nodes.size !== graph.nodes.length)
    throw Error("Node IDs must be unique.");
  const seen = new Map<string, number>();
  const stack = new Set<string>();
  function walk(key: string, checks: number) {
    const n = nodes.get(key);
    if (!n) throw Error("Broken edge to " + key);
    if (stack.has(key)) throw Error("Cycle at " + key);
    if (seen.has(key)) {
      if (n.kind !== "stop" && seen.get(key) !== checks)
        throw Error("Paths do not agree on checked evidence.");
      return;
    }
    stack.add(key);
    seen.set(key, checks);
    switch (n.kind) {
      case "check":
        if (
          checks < 0 ||
          n.rules.some((r, i) => r !== evidenceKeys[checks + i]?.id)
        )
          throw Error("Keep all required evidence checks in catalog order.");
        if (nodes.get(n.fail)?.kind !== "stop")
          throw Error("Every failed check must stop.");
        walk(n.fail, checks);
        walk(n.pass, checks + n.rules.length);
        break;
      case "segment":
        if (checks < 2)
          throw Error("Check suppression and supplier eligibility first.");
        walk(n.match, checks);
        walk(n.other, checks);
        break;
      case "agent":
        if (checks !== evidenceKeys.length)
          throw Error("Check all evidence before an agent runs.");
        walk(n.next, checks);
        break;
      case "draft":
        if (checks !== evidenceKeys.length)
          throw Error("Draft before full verification.");
        if (
          /[{}]/.test(
            (n.subject + " " + n.body).replace(
              /{{(owner|opening|company)}}/g,
              "",
            ),
          ) ||
          /[\r\n]/.test(n.subject)
        )
          throw Error("Use only owner, opening and company variables.");
        if (nodes.get(n.next)?.kind !== "review")
          throw Error("All drafts require human review.");
        walk(n.next, -1);
        break;
      case "review":
        if (checks !== -1) throw Error("Review requires an exact draft.");
        break;
    }
    stack.delete(key);
  }
  walk(graph.entry, 0);
  if (seen.size !== nodes.size || !graph.nodes.some((n) => n.kind === "review"))
    throw Error("Connect every node, including a path to review.");
  return { graph, nodes };
}

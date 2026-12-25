import { z } from "zod";
import {
  amend,
  editSchema,
  editContract,
  type Edit,
} from "../../app/agents/rewrite";
export {
  editSchema,
  editContract,
  eligibleTools,
  type Edit,
} from "../../app/agents/rewrite";
import { compile, digest, type Cohort, type Graph } from "./graph";

export const editId = (scope: string, edit: Edit) =>
  digest([scope, editContract, editSchema.parse(edit)]);
export function revisedGraph(graph: Graph, edits: Map<string, Edit>) {
  if (!edits.size) return compile(graph);
  let applied = 0;
  const nodes = graph.nodes.map((n) => {
    if (n.kind !== "agent" || !edits.has(n.id)) return n;
    applied++;
    return amend(n, edits.get(n.id)!);
  });
  if (applied !== edits.size)
    throw Error("Revision references an absent agent.");
  return compile({ ...graph, nodes });
}

const cited = z.strictObject({
  finding: z.string().trim().min(1).max(260),
  value: z.string().min(1).max(180),
  source: z.string().min(1).max(500),
  observedAt: z.iso.datetime(),
});
// Check the result against the same company snapshot the actual tool used.
// A plausible source or another company's citation cannot pass by itself.
export function verifyCitation(
  tool: Edit["tool"],
  row: Pick<Cohort["rows"][number], "owner" | "opening" | "evidence">,
  called: string[],
  text: string,
  originalTime?: string,
) {
  const fact = tool === "team_owner" ? row.owner : row.opening;
  const stamp = row.evidence[tool === "team_owner" ? "owner" : "live"];
  if (!called.includes(tool) || !fact || stamp?.status !== "verified")
    return false;
  try {
    const value = cited.parse(JSON.parse(text));
    return (
      value.value === fact &&
      value.source === stamp.source &&
      value.observedAt === (originalTime ?? stamp.observedAt) &&
      Date.parse(value.observedAt) <= Date.parse(stamp.observedAt)
    );
  } catch {
    return false;
  }
}

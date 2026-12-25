import { createHash } from "node:crypto";
import { checkGraph } from "../../app/agents/contract";
import { follow, type Cohort } from "../../app/agents/records";
export {
  type Graph,
  control,
  graphSchema,
  evidenceKeys,
} from "../../app/agents/contract";
export {
  type Cohort,
  type Decision,
  cohortSchema,
  leadSchema,
  examples,
} from "../../app/agents/records";

export const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function compile(input: unknown) {
  const checked = checkGraph(input);
  return { ...checked, revision: digest(checked.graph) };
}
export function assess(input: unknown, cohort: Cohort) {
  const { graph, nodes, revision } = compile(input);
  const decisions = cohort.rows.map((row) => follow(nodes, graph.entry, row));
  const counts = { held: 0, research: 0, excluded: 0, review: 0 };
  const reasons = new Map<string, number>();
  for (const d of decisions) {
    counts[d.status]++;
    reasons.set(d.reason, (reasons.get(d.reason) ?? 0) + 1);
  }
  return {
    graph,
    revision,
    decisions,
    summary: {
      companies: decisions.length,
      counts,
      reasons: Object.fromEntries(reasons),
    },
  };
}
export function compare(
  controlInput: unknown,
  candidateInput: unknown,
  cohort: Cohort,
) {
  const a = assess(controlInput, cohort),
    b = assess(candidateInput, cohort);
  if (a.revision === b.revision)
    throw Error("Specify a different revision for the candidate.");
  const changed: string[] = [];
  const matched: string[] = [];
  for (const [i, original] of a.decisions.entries()) {
    const next = b.decisions[i];
    if (original.status === "review" && next.status === "review") {
      matched.push(original.id);
      if (digest(original.draft) !== digest(next.draft))
        changed.push(original.id);
    }
  }
  return { a, b, matched, changed };
}

import { useEffect, useState } from "react";
import { type Activity } from "./activity";
import {
  graphSchema,
  toolLabels,
  type Graph,
  type Specialist,
} from "./contract";
import { chain } from "./chain";

// The report has a revision and tool IDs only. Names and output labels come
// from a matching local definition. Never guess from a similar graph.
async function match(graph: Graph, run: NonNullable<Activity["rehearsal"]>) {
  const canonical = graphSchema.parse(graph);
  const bytes = new TextEncoder().encode(JSON.stringify(canonical));
  const sha = await crypto.subtle.digest("SHA-256", bytes);
  const revision = Array.from(new Uint8Array(sha), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (revision !== run.revision) return null;
  const { agents } = chain(canonical);
  if (
    agents.length !== run.calls.length ||
    run.calls.some((calls, i) =>
      calls.some((t) => !agents[i].tools.includes(t)),
    )
  )
    return null;
  return agents;
}
export function Rehearsal({
  graph,
  report,
}: {
  graph: Graph;
  report: Activity;
}) {
  const run = report.rehearsal!;
  const { intake, A, B } = report.rounds[0];
  const [agents, set] = useState<Specialist[] | null | undefined>();
  useEffect(() => {
    let current = true;
    set(undefined);
    match(graph, run)
      .catch(() => null)
      .then((found) => {
        if (current) set(found);
      });
    return () => {
      current = false;
    };
  }, [graph, run]);
  return (
    <div className="wa-walk">
      <h4>Steps and tools</h4>
      {agents === null && (
        <p>
          Open the saved workflow that produced this report to see agent names
          and outputs.
        </p>
      )}
      <ol>
        {run.calls.map((calls, i) => {
          const agent = agents?.[i];
          return (
            <li key={i}>
              <strong>{agent?.name ?? "Step " + (i + 1)}</strong>
              <span>
                {calls.length
                  ? calls.map((t) => toolLabels[t]).join(" · ")
                  : "No tool calls"}
              </span>
              {agent && (
                <small>
                  {agents?.[i - 1]?.output ?? "Eligible company"} →{" "}
                  {agent.output}
                </small>
              )}
            </li>
          );
        })}
      </ol>
      <h4>Sample companies</h4>
      <p>
        {intake.companies.toLocaleString("en-US")} checked · {intake.review}{" "}
        eligible · {intake.held} held ·{" "}
        {intake.research.toLocaleString("en-US")} need research ·{" "}
        {intake.excluded} excluded
      </p>
      <p>
        {A.assigned} assigned the original draft and {B.assigned} assigned the
        variation. No replies or conversions were simulated.
      </p>
    </div>
  );
}

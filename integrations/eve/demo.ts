import { mockModel } from "eve/evals";
import { start } from "../../app/agents/chain";
import { compile } from "./graph";
import type { Book } from "./book";
import { design, executeFlow } from "./operator";
import { examples } from "./graph";

// A scripted author exercises Eve tool routing offline. It never evaluates a real brief.
export function demoProposal() {
  const definition = start();
  const draft = definition.nodes.find((n) => n.kind === "draft")!;
  draft.body =
    "Hi {{owner}}, would two profiles for the {{opening}} role at {{company}} be helpful?";
  return compile(definition);
}
export function demoAuthor() {
  const { graph, revision } = demoProposal();
  return mockModel(({ toolResults }) => {
    if (!toolResults.length) return { toolCalls: [{ name: "read_context" }] };
    if (toolResults.length === 1)
      return {
        toolCalls: [
          {
            name: "compare_graph",
            input: {
              workflow: JSON.stringify(graph),
              hypothesis:
                "Asking about two profiles will lead to more qualified conversations.",
            },
          },
        ],
      };
    if (toolResults.length === 2)
      return { toolCalls: [{ name: "select_revision", input: { revision } }] };
    return "Proposal selected for review.";
  });
}
export function demoSpecialist() {
  return mockModel(({ tools, toolResults, lastUserMessage }) => {
    if (tools.length && !toolResults.length)
      return { toolCalls: tools.map((t) => ({ name: t.name })) };
    const { prior } = JSON.parse(lastUserMessage!);
    const facts = toolResults.map((t) => JSON.stringify(t.output)).join(" ");
    return [
      "Offline tool sample.",
      prior ? "Received " + prior.field + "." : "",
      facts,
    ]
      .join(" ")
      .trim();
  });
}
export async function demo(book: Book) {
  const cohort = examples();
  const plan = await design(
    book,
    "Compare a shorter opening with the original.",
    cohort,
    demoAuthor(),
  );
  const execution = await executeFlow(
    book,
    plan.candidate,
    cohort,
    plan.experiment.companyIds[0],
    demoSpecialist(),
  );
  return {
    mode: "Scripted offline Eve test on fictional records",
    experiment: plan.id,
    assigned: plan.experiment.companyIds.length,
    execution,
  };
}

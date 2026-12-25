import { mockModel } from "eve/evals";
import { activitySchema } from "../../app/agents/activity";
import { Book } from "./book";
import { demoSpecialist } from "./demo";
import { digest, examples, type Graph } from "./graph";
import { cycleMission, missionSchema } from "./mission";
import { report } from "./mission-report";
import { dispatchOne, packets } from "./queue";

// Exercise the same comparison and selection tools available to a paid planner.
// Only the host can supply a graph when the workflow is fixed.
export function scriptedEditor() {
  return mockModel(({ toolResults }) => {
    if (!toolResults.length) return { toolCalls: [{ name: "read_context" }] };
    if (toolResults.length === 1) {
      const { baseline } = toolResults[0].output as { baseline: Graph };
      const draft = baseline.nodes.find((n) => n.kind === "draft")!;
      const sample =
        "Hi {{owner}}, would two profiles for the {{opening}} role at {{company}} be helpful?";
      return {
        toolCalls: [
          {
            name: "compare_graph",
            input: {
              hypothesis:
                "A shorter request may lead to more qualified conversations.",
              subject: draft.subject,
              body:
                draft.body === sample
                  ? "Hi {{owner}}, should I send a sample profile for {{company}}?"
                  : sample,
            },
          },
        ],
      };
    }
    if (toolResults.length === 2) {
      const { revision } = toolResults[1].output as { revision?: string };
      if (revision)
        return {
          toolCalls: [{ name: "select_revision", input: { revision } }],
        };
    }
    return "Rehearsal finished.";
  });
}

// Ignore the operator's actual source directory, provider environment and private
// ledger. The report keeps tool IDs and the revision, excluding inputs and drafts.
export async function tryMission(input: unknown) {
  const config = missionSchema.parse(input);
  if (
    !config.workflow ||
    !config.specialistSessions ||
    config.discovery ||
    config.workspace === "fixtures" ||
    config.model !== "fixture/offline"
  )
    throw Error("Choose an offline canvas mission.");
  const book = new Book(config.workspace, null);
  try {
    const feed = examples();
    const now = new Date(feed.asOf);
    const context = {
      config,
      clock: () => now,
      inputs: digest([feed, []]),
      current: () => true,
    };
    const plan = await cycleMission(book, config, {
      now,
      feed,
      observations: [],
      model: scriptedEditor(),
    });
    if (plan.phase !== "observing")
      throw Error(
        "The sample could not form two eligible groups. Check the draft length and placeholders.",
      );
    const work = await dispatchOne(book, context, {
      scope: "mission",
      model: demoSpecialist(),
    });
    const index = packets(book, context);
    const ready = "ready" in index ? index.ready : undefined;
    const company = ready?.[0]?.companyId;
    if (work.state !== "completed" || !company || ready?.length !== 1)
      throw Error("The scripted agents could not complete the workflow.");
    const output = packets(book, context, company);
    if (
      !("notes" in output) ||
      output.state !== "manual review" ||
      !output.notes?.length
    )
      throw Error("The sample did not produce a review packet.");
    return activitySchema.parse({
      ...report(book),
      mode: "rehearsal",
      rehearsal: {
        revision: digest(config.workflow),
        calls: output.notes.map((n) => n.called),
      },
    });
  } finally {
    book.close();
  }
}

import { mockModel } from "eve/evals";
import { Book } from "./book";
import { inspectEdit } from "./rewrite-probe";
import { demoAuthor } from "./demo";
import { recoveryConfig, recoveryModel } from "./recovery-drill";
import { cycleMission, missionSchema } from "./mission";
import { report } from "./mission-report";
import { dispatchOne, packets } from "./queue";

export function rewriteConfig() {
  const original = recoveryConfig();
  const config = missionSchema.parse({
    ...original.config,
    workspace: "fictional-step-edit",
    specialistSessions: { daily: 30, total: 60 },
    rewriteSessions: { daily: 5, total: 10 },
  });
  return { ...original, config, context: { ...original.context, config } };
}

export const exampleEdit = {
  tool: "team_owner",
  instruction:
    "Check which team the hiring owner represents. Give one cautious finding and cite only the verified owner record.",
} as const;
export function rewriteModel(invalid = false) {
  return mockModel(({ tools, toolResults, lastUserMessage }) => {
    if (tools.some((t) => t.name === "revise_step")) {
      if (toolResults.length) return "Test this instruction.";
      return { toolCalls: [{ name: "revise_step", input: exampleEdit }] };
    }
    const input = JSON.parse(lastUserMessage!);
    if (!toolResults.length && tools.length)
      return { toolCalls: tools.map((t) => ({ name: t.name })) };
    if (input.purpose.includes(exampleEdit.instruction)) {
      const evidence = toolResults.find((t) => t.name === "team_owner")!
        .output as { owner: string; source: string; observedAt: string };
      return JSON.stringify({
        finding: "Confirm hiring responsibility with the named owner.",
        value: evidence.owner,
        source: invalid ? "unverified" : evidence.source,
        observedAt: evidence.observedAt,
      });
    }
    if (input.prior?.field === "Role brief")
      return "Synthetic overflow. ".repeat(115);
    return "Check the hiring evidence and retain uncertainty.";
  });
}

async function simulate() {
  const { config, feed, context, now } = rewriteConfig();
  const book = new Book(config.workspace, null);
  try {
    for (const [i, expected] of [
      "failed",
      "repair trial",
      "completed",
      "completed",
      "failed",
      "rewrite trial",
      "completed",
      "completed",
    ].entries()) {
      now.setUTCMinutes(i * 5);
      await cycleMission(book, config, {
        feed,
        now,
        observations: [],
        model: demoAuthor(),
      });
      const result = await dispatchOne(book, context, {
        model: i < 5 ? recoveryModel(i === 4) : rewriteModel(),
        scope: "mission",
        repair: true,
        rewrite: true,
      });
      if (result.state !== expected)
        throw Error("Unexpected step revision state " + i + " " + result.state);
    }
    const ready = packets(book, context).ready;
    if (
      ready?.length !== 2 ||
      ready.some(
        (r, i) =>
          r.companyId !== feed.rows[i + 4].id ||
          !("modified" in packets(book, context, r.companyId)),
      )
    )
      throw Error("New packets do not match the revised workflow.");
    const snapshot = report(book, "example");
    const inspection = inspectEdit(
      book,
      snapshot.recovery!.rewrites!.cases[0].id,
    );
    return { snapshot, inspection };
  } finally {
    book.close();
  }
}

export async function rewriteDrill() {
  return (await simulate()).snapshot;
}
export async function exampleInspection() {
  return (await simulate()).inspection;
}

import { mockModel } from "eve/evals";
import { Book } from "./book";
import { demoAuthor } from "./demo";
import { drillConfig } from "./mission-drill";
import { digest, examples } from "./graph";
import { cycleMission, missionSchema } from "./mission";
import { report } from "./mission-report";
import { dispatchOne } from "./queue";

export function recoveryConfig() {
  const config = missionSchema.parse({
    ...drillConfig,
    workspace: "fictional-recovery",
    source: { id: "sample", openingAliases: [] },
    specialistSessions: { daily: 18, total: 30 },
    repairSessions: { daily: 5, total: 10 },
  });
  const feed = examples();
  feed.rows = feed.rows
    .filter(
      (r) =>
        r.owner &&
        Object.values(r.evidence).every((e) => e.status === "verified"),
    )
    .slice(0, 160);
  const now = new Date(feed.asOf);
  const context = {
    config,
    clock: () => now,
    current: () => true,
    inputs: digest([feed, []]),
  };
  return { config, feed, now, context };
}

// All responses and failures are staged. The controller, case leases, regression
// checks, rollback and work-log export run through the production code paths.
export function recoveryModel(regress = false) {
  return mockModel(({ tools, toolResults, lastUserMessage }) => {
    if (tools.some((t) => t.name === "propose_rule")) {
      if (!toolResults.length)
        return {
          toolCalls: [{ name: "propose_rule", input: { rule: "brief" } }],
        };
      return "Test a shorter result.";
    }
    const input = JSON.parse(lastUserMessage!);
    if (!toolResults.length && tools.length)
      return { toolCalls: tools.map((t) => ({ name: t.name })) };
    if (
      input.prior?.field === "Role brief" &&
      (!input.responseLimit || regress)
    )
      return "Synthetic overflow. ".repeat(115);
    return "Fictional example. Confirm team ownership independently.";
  });
}

export async function recoveryDrill() {
  const { config, feed, now, context } = recoveryConfig();
  const b = new Book(config.workspace, null);
  try {
    const expected = [
      "failed",
      "repair trial",
      "completed",
      "completed",
      "failed",
      "isolated",
    ];
    for (const [i, state] of expected.entries()) {
      now.setUTCMinutes(i * 5);
      await cycleMission(b, config, {
        feed,
        now,
        observations: [],
        model: demoAuthor(),
      });
      const run = await dispatchOne(b, context, {
        model: recoveryModel(i === 4),
        scope: "mission",
        repair: true,
      });
      if (run.state !== state)
        throw Error("Unexpected recovery phase " + i + " " + run.state);
    }
    return report(b, "example");
  } finally {
    b.close();
  }
}

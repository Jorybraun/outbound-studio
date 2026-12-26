import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockModel } from "eve/evals";
import type { Choice, Day } from "../../app/agents/daily";
import { Book } from "./book";
import { boardFixture, saveExample, sampleTime } from "./discovery-drill";
import { demoAuthor, demoSpecialist } from "./demo";
import { report } from "./mission-report";
import { runFiles } from "./supervise";

export const atHour = (hour: number) =>
  new Date(Date.parse(sampleTime) + hour * 3600000);
export function dailyFixture() {
  const dir = mkdtempSync(join(tmpdir(), "studio-day-"));
  const fixture = boardFixture(100);
  fixture.config.workspace = "fictional-daily";
  fixture.config.directorSessions = { daily: 1, total: 4 };
  fixture.config.specialistSessions = { daily: 9, total: 30 };
  for (const item of fixture.evidence.accounts.slice(-4))
    item.suppression!.status = "blocked";
  saveExample(dir, fixture);
  writeFileSync(join(dir, "observations.json"), "[]");
  return {
    file: join(dir, "mission.json"),
    dir,
    fixture,
    open: () => new Book(fixture.config.workspace, dir),
  };
}

// Only the fictional author is scripted. Real decisions must come through the
// same Eve tools, be validated and then pass a separate transactional limit.
export function dailyAuthor(
  decide?: (
    work: Record<string, unknown>,
    history: { days: Day[]; outcomes: unknown[]; actions: unknown[] },
  ) => Choice,
) {
  return mockModel(({ toolResults }) => {
    if (!toolResults.length) return { toolCalls: [{ name: "inspect_day" }] };
    if (toolResults.length === 1)
      return { toolCalls: [{ name: "read_history" }] };
    if (toolResults.length === 2) {
      const { work } = toolResults[0].output as {
        work: Record<string, unknown>;
      };
      const history = toolResults[1].output as {
        days: Day[];
        outcomes: unknown[];
        actions: unknown[];
      };
      const plan = decide
        ? decide(work, history)
        : history.days[0]?.completed === 1
          ? { order: "balanced", reason: "coverage", target: 2 }
          : { order: "assigned", reason: "quality", target: 1 };
      return { toolCalls: [{ name: "set_plan", input: plan }] };
    }
    return "Daily choice submitted.";
  });
}
export function dailyGrant() {
  return {
    model: demoAuthor(),
    director: dailyAuthor(),
    specialists: { scope: "mission" as const, model: demoSpecialist() },
  };
}
export async function dailyDrill() {
  const f = dailyFixture();
  // Restart the worker after every pass. The last day starts only after Eve has
  // read the result of the prior day, even with unchanged source files.
  for (const h of [22.25, 23, 24.25, 24.5, 25]) {
    const book = f.open();
    try {
      const result = await runFiles(book, f.file, {
        ...dailyGrant(),
        now: atHour(h),
      });
      if (result.phase !== "observing" || !result.daily)
        throw Error("No daily plan. " + result.phase);
    } finally {
      book.close();
    }
  }
  const book = f.open();
  try {
    const snapshot = report(book, "example");
    const [today, prior] = snapshot.daily?.days ?? [];
    if (
      today?.completed !== 2 ||
      prior?.completed !== 1 ||
      today.state !== "reached" ||
      prior.state !== "closed"
    )
      throw Error(
        "Unexpected daily results. " + JSON.stringify(snapshot.daily),
      );
    return snapshot;
  } finally {
    book.close();
  }
}

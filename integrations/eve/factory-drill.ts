import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mockModel } from "eve/evals";
import { replayOriginal } from "./factory-policy";
import { baseline, evaluate } from "./factory-compiler";
import { Book } from "./book";
import { demoAuthor } from "./demo";
import { boardFixture, sampleTime, saveExample } from "./discovery-drill";
import { fixtureProject, inspectReview } from "./factory-git";
import type { Program } from "../../app/agents/factory";
import { report } from "./mission-report";
import { runFiles } from "./supervise";

export function titleProgram(keep: string): Program {
  return [
    { op: "unicode", form: "NFKC" },
    { op: "lowercase" },
    { op: "words", keep },
    { op: "trim" },
  ];
}
export function fixtureAuthor() {
  const steps = titleProgram("+#");
  return mockModel(({ toolResults }) => {
    switch (toolResults.length) {
      case 0:
        return { toolCalls: [{ name: "inspect_incident" }] };
      case 1:
        return {
          toolCalls: [
            { name: "test_policy", input: { steps: titleProgram("+") } },
          ],
        };
      case 2:
        return { toolCalls: [{ name: "test_policy", input: { steps } }] };
      case 3:
        return {
          toolCalls: [
            {
              name: "select_patch",
              input: { revision: evaluate(steps).revision },
            },
          ],
        };
      default:
        return "Selected for independent review.";
    }
  });
}
export function softwareFixture() {
  const dir = mkdtempSync(join(tmpdir(), "studio-incident-"));
  const fixture = boardFixture(84);
  fixture.config.workspace = "fictional-factory";
  fixture.config.factorySessions = { daily: 1, total: 3 };
  fixture.config.discovery!.titles.push("C++ Engineer");
  for (const board of fixture.snapshots.boards.slice(0, 12)) {
    (board.data.jobs[1] as { title: string }).title = "C# Engineer";
  }
  saveExample(dir, fixture);
  writeFileSync(join(dir, "observations.json"), "[]");
  return {
    dir,
    fixture,
    file: join(dir, "mission.json"),
    project: fixtureProject(),
  };
}

export function runFactoryDrill() {
  return baseline().failed === 0 ? replayOriginal(runExample) : runExample();
}
async function runExample() {
  const { dir, fixture, file, project } = softwareFixture();
  const book = new Book(fixture.config.workspace, dir);
  try {
    const first = new Date(sampleTime);
    const options = {
      reviewCode: true,
      model: demoAuthor(),
      factory: { model: fixtureAuthor(), project },
    };
    await runFiles(book, file, { ...options, now: first });
    if (book.factory.summary(sampleTime)?.state !== "watching")
      throw Error("No first incident.");
    const second = await runFiles(book, file, {
      ...options,
      now: new Date(+first + 3600000),
    });
    const activity = report(book, "example");
    if (second.maintenance !== "review" || activity.factory?.state !== "review")
      throw Error(
        "No verified patch. " + second.phase + " " + second.maintenance,
      );
    const review = inspectReview(
      project,
      book.factory.artifact(activity.factory.id),
    );
    return { activity, review, project };
  } finally {
    book.close();
  }
}

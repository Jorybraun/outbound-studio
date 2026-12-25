import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { Book, workspace } from "./book";
import { cohortSchema, examples, assess } from "./graph";
import { design, executeFlow } from "./operator";
import { demo, demoSpecialist } from "./demo";
import { start } from "../../app/agents/chain";

const help = `Local Outbound Studio operator

  demo                                 Scripted Eve walkthrough on fictional companies
  example                              Print an editable starter workflow
  check <flow.json>                    Static cohort counts and first stops
  rehearse <flow.json> <company-id>    Offline Eve test with fixture tool results
  plan <brief.txt> --allow-model       Compare a proposed workflow (provider call)
  execute <flow.json> <company-id> --allow-model
                                       Run the approved model up to draft review
  candidate <experiment-id>            Print the selected workflow JSON
  review <experiment-id> [company-id]  Inspect assigned templates and holds
  observe <experiment-id> <events.json> Record human-confirmed observations
  sweep | tick | watch                 Re-evaluate windows once or hourly
  history | lessons                    Inspect local evidence

Default scope is fictional fixtures. Supply --workspace <id> and --cohort <path>
for a separate snapshot. Commands without snapshot input only need --workspace.
Provider calls require STUDIO_EVE_MODEL and --allow-model. No delivery tools.`;
class UsageError extends Error {}
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
function read(path: string) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    throw new UsageError("Could not open that input file.");
  }
}
function live(authorized?: boolean) {
  const id = process.env.STUDIO_EVE_MODEL?.trim();
  if (
    !authorized ||
    !id ||
    id === "workspace/default" ||
    !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(id)
  )
    throw new UsageError(
      "Model access is disabled. Explicitly approve a provider/model via STUDIO_EVE_MODEL and --allow-model.",
    );
  return id;
}
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      cohort: { type: "string" },
      "fixture-dir": { type: "string" },
      workspace: { type: "string" },
      "allow-model": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  const [op, file, second] = positionals;
  if (!op || values.help) return console.log(help);
  const counts: Record<string, number[]> = {
    demo: [0],
    example: [0],
    check: [1],
    rehearse: [2],
    plan: [1],
    execute: [2],
    candidate: [1],
    review: [1, 2],
    observe: [2],
    sweep: [0],
    tick: [0],
    watch: [0],
    history: [0],
    lessons: [0],
  };
  if (
    !Object.hasOwn(counts, op) ||
    !counts[op].includes(positionals.length - 1)
  )
    throw new UsageError(help);
  const scoped = values.workspace !== undefined;
  if (scoped && values.workspace === "fixtures")
    throw new UsageError("The fixtures workspace is reserved.");
  if (
    values.cohort &&
    (!scoped || !["plan", "execute", "review", "check"].includes(op))
  )
    throw new UsageError(
      "A private cohort needs its own workspace for plan, check, execute or review.",
    );
  if (scoped && ["demo", "rehearse", "example"].includes(op))
    throw new UsageError("Use the fixture workspace for offline demos.");
  if (
    scoped &&
    ["check", "plan", "execute", "review"].includes(op) &&
    !values.cohort
  )
    throw new UsageError("Use --cohort with the named workspace.");
  if (op === "example") return print(start());
  const model = ["plan", "execute"].includes(op)
    ? live(values["allow-model"])
    : null;
  const cohort = () =>
    values.cohort
      ? cohortSchema.parse(JSON.parse(read(values.cohort)))
      : examples();
  if (
    values["fixture-dir"] !== undefined &&
    (scoped || model || !values["fixture-dir"])
  )
    throw new UsageError(
      "Only offline fixtures can use a temporary directory.",
    );
  const book = new Book(
    workspace.parse(values.workspace ?? "fixtures"),
    values["fixture-dir"],
  );
  try {
    switch (op) {
      case "demo":
        return print(await demo(book));
      case "check": {
        const { revision, summary, decisions } = assess(
          JSON.parse(read(file)),
          book.guard(cohort()),
        );
        return print({
          revision,
          summary,
          reviewExamples: decisions
            .filter((d) => d.status === "review")
            .slice(0, 5)
            .map((d) => d.id),
          mode: "Static preview. Agent steps were not run.",
        });
      }
      case "plan": {
        const plan = await design(book, read(file), cohort(), model!);
        return print({
          id: plan.id,
          hypothesis: plan.hypothesis,
          revision: plan.experiment.revisionB,
          assigned: plan.experiment.companyIds.length,
          next: "Inspect the candidate and review the assigned drafts.",
        });
      }
      case "rehearse":
      case "execute":
        return print({
          mode: model ? "Provider execution" : "Offline scripted tools",
          ...(await executeFlow(
            book,
            JSON.parse(read(file)),
            cohort(),
            second,
            model ?? demoSpecialist(),
          )),
        });
      case "candidate":
        return print(book.get(file).candidate);
      case "review": {
        const rows = book.inspect(file, cohort());
        if (!second)
          return print(
            rows
              .filter((r) => r.arm)
              .map(({ companyId, arm, status, reason }) => ({
                companyId,
                arm,
                status,
                reason,
              })),
          );
        const row = rows.find((r) => r.companyId === second);
        if (!row) throw new UsageError("Company ID missing from snapshot.");
        return print({
          mode: "Static template review. Agent steps were not run.",
          ...row,
        });
      }
      case "observe":
        return print(book.record(file, JSON.parse(read(second))));
      case "history":
        return print(book.history());
      case "lessons":
        return print(book.lessons());
      case "sweep":
        return print(book.sweep());
      case "tick":
        return print(book.tick());
      case "watch": {
        const loop = () => {
          print(book.tick());
          setTimeout(loop, 3600000 - (Date.now() % 3600000));
        };
        for (const event of ["SIGTERM", "SIGINT"] as const)
          process.once(event, () => {
            book.close();
            process.exit(0);
          });
        loop();
        return;
      }
    }
  } finally {
    if (op !== "watch") book.close();
  }
}
main().catch((e) => {
  if (e instanceof UsageError) console.error(e.message);
  else if (e instanceof SyntaxError)
    console.error("Invalid JSON. Check input syntax.");
  else if (e instanceof z.ZodError)
    console.error("Invalid input at", e.issues[0].path.join("."));
  else
    console.error(
      "Stopped without delivery. Check the graph, model selection, snapshot, experiment ID and local history.",
    );
  process.exitCode = 1;
});

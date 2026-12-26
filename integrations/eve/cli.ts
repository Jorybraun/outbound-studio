import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { Book, workspace } from "./book";
import { cohortSchema, examples, assess } from "./graph";
import { design, executeFlow } from "./operator";
import { demo, demoSpecialist } from "./demo";
import { permission } from "./queue";
import { registry } from "./discovery-host";
import { followSupervisor, LocalLog } from "./watch-file";
import { ReviewError, reviewRoles, applyRoles } from "./people-review";
import { peopleDrill } from "./people-drill";
import { audienceDrill } from "./audience-drill";
import { dailyDrill } from "./daily-drill";
import { runFactoryDrill } from "./factory-drill";
import { inspectReview, projectRoot } from "./factory-git";
import { inspectEdit } from "./rewrite-probe";
import { rewriteDrill, exampleInspection } from "./rewrite-drill";
import { recoveryDrill } from "./recovery-drill";
import { discoveryDrill } from "./discovery-drill";
import { tryMission } from "./mission-example";
import {
  configuration,
  readPackets,
  runFiles,
  supervise,
  readLeads,
} from "./supervise";
import { pauseMission, status } from "./mission";
import { report } from "./mission-report";
import { drill } from "./mission-drill";
import { start } from "../../app/agents/chain";

const help = `Local Outbound Studio operator

  --work-log                           Let Studio follow a private local file during supervise
  people-example                       Export a fictional role review sheet
  people-report                        Show fictional directory decisions
  review-roles <mission.json>          Export a private role review sheet
  apply-roles <mission.json> <choices> Save checked local decisions
  audiences-report                     Rehearse two split-audience experiments offline
  daily-report                         Rehearse Eve's daily planning and research offline
  --allow-director                     Plan research with --allow-model --allow-specialists mission
  factory-report                       Reproduce and repair a title bug offline
  inspect-patch <case-id> --workspace ID  Verify and locate a private patch
  stop-patch <case-id> --workspace ID  Retire a title repair case
  --allow-factory                      Grant bounded source tests with --allow-model and --review-code
  rewrite-example                      Inspect the fictional before and after graphs
  rewrite-report                       Rehearse an evidence-backed step revision offline
  inspect-edit <case-id> --workspace ID Print revised instructions, graph and status privately
  --allow-rewrite                      Authorize step edits within the rewrite allowance
  recovery-report                      Reproduce, test and withdraw a response rule offline
  stop-repair <case-id> --workspace ID Withdraw a correction and isolate its route
  --allow-repair                       Allow paired tests under a separate mission budget
  try-mission <mission.json>           Rehearse a canvas mission offline and print a Work log report
  discovery-report                     Qualify fictional board data and print the aggregate report\n  drill                                Simulate two waves, a win and a late correction
  cycle <mission.json>                 Inspect a mission and check for work once
  supervise <mission.json>             Monitor local input changes and hourly checks
  report                               Export aggregate work log for Studio\n  status | pause | resume              Inspect or control a named workspace
  assigned <campaign-id> [company-id]  Review a protected mission snapshot
  sources <mission.json>               Describe pinned board registry and budget\n  leads <mission.json> [company-id]    Inspect company decisions and role evidence\n  --allow-boards <fingerprint>          Authorize reads of that approved registry\n  packets <mission.json> [company-id]  List or read current private research
  --allow-specialists <campaign-id|mission> with --allow-model enables the
  budgeted research queue for one exact trial or all validated mission graphs.

  cycle and supervise default to inspection. --allow-model authorizes the pinned
  provider. --review-code additionally creates an isolated source repair worktree.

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
      "review-code": { type: "boolean" },
      "allow-model": { type: "boolean" },
      "allow-repair": { type: "boolean" },
      "allow-rewrite": { type: "boolean" },
      "allow-boards": { type: "string" },
      "allow-specialists": { type: "string" },
      "work-log": { type: "boolean" },
      "allow-director": { type: "boolean" },
      "allow-factory": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  const [op, file, second] = positionals;
  if (!op || values.help) return console.log(help);
  const counts: Record<string, number[]> = {
    drill: [0],
    "drill-report": [0],
    "discovery-report": [0],
    "try-mission": [1],
    "recovery-report": [0],
    "rewrite-report": [0],
    "daily-report": [0],
    "audiences-report": [0],
    "people-example": [0],
    "people-report": [0],
    "review-roles": [1],
    "apply-roles": [2],
    "factory-report": [0],
    "inspect-patch": [1],
    "stop-patch": [1],
    "rewrite-example": [0],
    "inspect-edit": [1],
    "stop-repair": [1],
    report: [0],
    cycle: [1],
    supervise: [1],
    status: [0],
    pause: [0],
    resume: [0],
    assigned: [1, 2],
    packets: [1, 2],
    sources: [1],
    leads: [1, 2],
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
  const host = ["cycle", "supervise"].includes(op);
  if (values["work-log"] && op !== "supervise")
    throw new UsageError("Use --work-log with supervise only.");
  if (
    values["allow-director"] &&
    (!host ||
      !values["allow-model"] ||
      values["allow-specialists"] !== "mission")
  )
    throw new UsageError(
      "Daily plans require cycle or supervise, --allow-model and --allow-specialists mission.",
    );
  if (
    values["allow-repair"] &&
    (!host ||
      !values["allow-model"] ||
      values["allow-specialists"] !== "mission")
  )
    throw new UsageError(
      "Recovery requires cycle or supervise, --allow-model and --allow-specialists mission.",
    );
  if (values["allow-rewrite"] && !values["allow-repair"])
    throw new UsageError(
      "Step edits require --allow-repair and --allow-rewrite.",
    );
  if (
    values["allow-factory"] &&
    (!host ||
      !values["allow-model"] ||
      !values["review-code"] ||
      (values["allow-specialists"] &&
        values["allow-specialists"] !== "mission"))
  )
    throw new UsageError(
      "Software repair requires cycle or supervise, --review-code, --allow-model and a mission-wide grant.",
    );
  if (
    op === "stop-repair" ||
    op === "inspect-edit" ||
    op === "inspect-patch" ||
    op === "stop-patch"
  ) {
    if (
      Object.keys(values).length !== 1 ||
      !values.workspace ||
      values.workspace === "fixtures" ||
      !/^[a-f0-9]{10}$/.test(file)
    )
      throw new UsageError("Supply a recovery case ID and --workspace.");
    const book = new Book(workspace.parse(values.workspace));
    try {
      if (op === "stop-patch")
        return print(book.factory.stop(file, new Date().toISOString()));
      if (op === "inspect-patch")
        return print(inspectReview(projectRoot, book.factory.artifact(file)));
      if (op === "inspect-edit") return print(inspectEdit(book, file));
      return print(book.recovery.stop(file, new Date().toISOString()));
    } finally {
      book.close();
    }
  }
  const readApproval = values["allow-boards"];
  if (
    readApproval !== undefined &&
    (!host || !/^[a-f0-9]{64}$/.test(readApproval))
  )
    throw new UsageError(
      "Use a registry fingerprint with cycle or supervise only.",
    );
  if (op === "people-example" || op === "people-report") {
    if (Object.keys(values).length)
      throw new UsageError("Omit flags from fictional examples.");
    const drill = await peopleDrill();
    return print(op === "people-example" ? drill.sheet : drill.activity);
  }
  if (
    op === "sources" ||
    op === "leads" ||
    op === "review-roles" ||
    op === "apply-roles"
  ) {
    if (Object.keys(values).length)
      throw new UsageError("Use the mission file without permission flags.");
    const config = configuration(file);
    if (!config.discovery)
      throw new UsageError("Configure board discovery in the mission first.");
    if (op === "sources") return print(registry(config));
    const book = new Book(config.workspace);
    try {
      if (op === "review-roles") return print(reviewRoles(book, file));
      if (op === "apply-roles") {
        const raw = read(second);
        if (Buffer.byteLength(raw) > 1024 * 1024)
          throw new UsageError("The decision file exceeds 1 MiB.");
        try {
          return print(applyRoles(book, file, JSON.parse(raw)));
        } catch (error) {
          if (
            error instanceof ReviewError ||
            error instanceof SyntaxError ||
            error instanceof z.ZodError
          )
            throw error;
          throw new ReviewError(
            "Could not save these choices. Check the current sheet, exact passages and prior decisions.",
          );
        }
      }
      return print(readLeads(book, file, second));
    } finally {
      book.close();
    }
  }
  const scope = values["allow-specialists"];
  if (
    scope !== undefined &&
    (!host || !values["allow-model"] || !permission.safeParse(scope).success)
  )
    throw new UsageError(
      "Specialist dispatch requires cycle or supervise, --allow-model and a campaign ID or mission.",
    );
  if (op === "packets") {
    if (Object.keys(values).length)
      throw new UsageError(
        "Packet inspection takes only the mission file and optional company ID.",
      );
    const book = new Book(configuration(file).workspace);
    try {
      return print(readPackets(book, file, second));
    } finally {
      book.close();
    }
  }
  if (values["review-code"] && !host)
    throw new UsageError(
      "Only a mission can request an isolated repair patch.",
    );
  if (op === "try-mission") {
    if (Object.keys(values).length)
      throw new UsageError(
        "Rehearse a canvas mission without permission flags.",
      );
    const config = configuration(file);
    if (
      !config.workflow ||
      config.model !== "fixture/offline" ||
      config.discovery ||
      !config.specialistSessions
    )
      throw new UsageError(
        "Choose the offline mission file exported from the agent canvas.",
      );
    return print(await tryMission(config));
  }
  if (
    op === "drill" ||
    op === "drill-report" ||
    op === "discovery-report" ||
    op === "recovery-report" ||
    op === "rewrite-report" ||
    op === "daily-report" ||
    op === "audiences-report" ||
    op === "factory-report" ||
    op === "rewrite-example"
  ) {
    if (Object.keys(values).length)
      throw new UsageError(
        "Drill uses an isolated fixture workspace. Omit flags.",
      );
    if (op === "audiences-report") return print(await audienceDrill());
    if (op === "daily-report") return print(await dailyDrill());
    if (op === "factory-report")
      return print((await runFactoryDrill()).activity);
    if (op === "rewrite-example") return print(await exampleInspection());
    if (op === "rewrite-report") return print(await rewriteDrill());
    if (op === "recovery-report") return print(await recoveryDrill());
    if (op === "discovery-report") return print(await discoveryDrill());
    const example = await drill();
    return print(op === "drill" ? example : example.activity);
  }
  if (host) {
    if (values.workspace || values.cohort || values["fixture-dir"])
      throw new UsageError(
        "Use only the mission file and explicitly authorized capabilities.",
      );
    const config = configuration(file);
    if (
      readApproval &&
      (config.discovery?.input.mode !== "public" ||
        registry(config).fingerprint !== readApproval)
    )
      throw new UsageError(
        "External reads require the matching public board registry fingerprint.",
      );
    if (values["allow-director"] && !config.directorSessions)
      throw new UsageError(
        "Set directorSessions in a new mission before authorizing daily plans.",
      );
    if (scope && config.directorSessions && !values["allow-director"])
      throw new UsageError(
        "This mission requires explicit --allow-director for research.",
      );
    if (values["allow-factory"] && !config.factorySessions)
      throw new UsageError(
        "Set factorySessions in the mission before authorizing maintenance.",
      );
    if (values["allow-rewrite"] && !config.rewriteSessions)
      throw new UsageError(
        "Set a rewrite allowance before authorizing step edits.",
      );
    if (values["allow-repair"] && !config.repairSessions)
      throw new UsageError(
        "Set a repair session budget before authorizing recovery.",
      );
    const model = values["allow-model"] ? live(true) : undefined;
    if (model && model !== config.model)
      throw new UsageError("The provider must match the pinned mission model.");
    if (scope && !config.specialistSessions)
      throw new UsageError(
        "Set specialistSessions in the original mission before authorizing research.",
      );
    const book = new Book(config.workspace);
    const options = {
      model: scope && scope !== "mission" ? undefined : model,
      director: values["allow-director"] ? model : undefined,
      reviewCode: values["review-code"],
      factory: values["allow-factory"] && model ? { model } : undefined,
      boards: readApproval ? { fingerprint: readApproval } : undefined,
      specialists:
        model && scope
          ? {
              model,
              scope,
              repair: values["allow-repair"],
              rewrite: values["allow-rewrite"],
            }
          : undefined,
    };
    try {
      if (op === "cycle") return print(await runFiles(book, file, options));
      const controller = new AbortController();
      for (const event of ["SIGINT", "SIGTERM"] as const)
        process.once(event, () => controller.abort());
      if (values["work-log"]) {
        const log = new LocalLog();
        console.error(
          "Follow this private file in Studio after the first check\n" +
            log.path,
        );
        await followSupervisor(
          log,
          book,
          file,
          options,
          controller.signal,
          print,
        );
      } else await supervise(book, file, options, controller.signal, print);
    } finally {
      book.close();
    }
    return;
  }
  const scoped = values.workspace !== undefined;
  if (
    ["assigned", "pause", "resume", "status", "report"].includes(op) &&
    !scoped
  )
    throw new UsageError("Supply --workspace for mission commands.");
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
      case "report":
        return print(report(book));
      case "status":
        return print(status(book));
      case "pause":
      case "resume": {
        pauseMission(book, op === "pause");
        return print(status(book));
      }
      case "assigned":
      case "review": {
        const rows = book.inspect(
          file,
          op === "assigned" ? book.snapshot(file) : cohort(),
          new Date(),
        );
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
        if (book.managed(file))
          throw new UsageError(
            "Use observations.json and a mission cycle to record these outcomes.",
          );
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
  if (e instanceof UsageError || e instanceof ReviewError)
    console.error(e.message);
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

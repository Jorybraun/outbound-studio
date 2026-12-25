import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  type Pipeline,
  type Scenario,
  runPipeline,
} from "../../app/preview/pipeline/tools";
import { diagnose } from "./monitor";

// Only a working copy of a registered synthetic pipeline lives here. Studio and
// LangGraph have no loader for this database. A check never runs model-authored code.
const file = "evidence/eve-sandbox.sqlite3";
type Entry = {
  runId: string;
  at: string;
  source: string;
  cause: "tool" | "schedule";
  revision: string;
  scenario: Scenario;
  action: "repaired" | "reused" | "healthy" | "rolled back" | "blocked";
  before: Pipeline;
  after: Pipeline;
  countBefore: number;
  countAfter: number;
  lessonRun: string | null;
  next: string;
};
function decode(data: { payload?: unknown } | undefined): Entry | undefined {
  return data ? JSON.parse(String(data.payload)) : undefined;
}
export function sandboxHistory(source: string) {
  const baseline = diagnose(source, "normal");
  const scope = baseline.scope + "/" + baseline.revision;
  const plan = [
    "Check the source field on each UTC hour.",
    "Compare every record against the healthy fixture.",
    "Record the decision and hold any failed check for review.",
  ];
  if (!existsSync(file)) return { scope, plan, work: [] };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const work = db
      .prepare(
        "SELECT payload FROM runs WHERE scope=? ORDER BY rowid DESC LIMIT 24",
      )
      .all(scope)
      .map((row) => decode(row)!);
    return { scope, plan, work };
  } finally {
    db.close();
  }
}

export function cycle(
  source: string,
  scenario: Scenario,
  request: "check" | "rollback" = "check",
  now = new Date(),
  cause: "tool" | "schedule" = "tool",
) {
  const diagnosis = diagnose(source, scenario);
  const { original, revision } = diagnosis;
  const scope = diagnosis.scope + "/" + revision;
  const at = now.toISOString();
  // Duplicated ticks share a receipt. A rollback suspends automatic reapplication.
  const slot = at.slice(0, 13) + "/" + scenario + "/" + request;
  mkdirSync("evidence", { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=3000; BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS runs(scope TEXT,slot TEXT,payload TEXT,PRIMARY KEY(scope,slot));`);
    const seen = decode(
      db
        .prepare("SELECT payload FROM runs WHERE scope=? AND slot=?")
        .get(scope, slot),
    );
    if (seen) {
      db.exec("COMMIT");
      return { ...seen, replayed: true };
    }
    const last = decode(
      db
        .prepare(
          "SELECT payload FROM runs WHERE scope=? ORDER BY rowid DESC LIMIT 1",
        )
        .get(scope),
    );
    const baseline = runPipeline(original, "normal");
    const before = last?.after ?? original;
    if (
      before.source !== source ||
      JSON.stringify(before.stages) !== JSON.stringify(original.stages)
    )
      throw Error("Unexpected sandbox state.");
    const prior = runPipeline(before, scenario);
    const lesson = decode(
      db
        .prepare(
          `SELECT payload FROM runs WHERE scope=? AND json_extract(payload,'$.scenario')=?
      AND json_extract(payload,'$.action')='repaired' ORDER BY rowid DESC LIMIT 1`,
        )
        .get(scope, scenario),
    );
    const target = lesson?.after ?? diagnosis.proposal ?? original;
    const next = runPipeline(target, scenario);
    // A past win is a hypothesis. Recheck every decision, including the reason for a stop.
    const safe =
      target.source === source &&
      !next.finding &&
      diagnosis.result !== "blocked" &&
      JSON.stringify(target.stages) === JSON.stringify(original.stages) &&
      next.rows.length === baseline.rows.length &&
      baseline.rows.every(
        (row, i) =>
          next.rows[i].id === row.id &&
          next.stops.get(row.id)?.rule.id ===
            baseline.stops.get(row.id)?.rule.id,
      );
    const locked = last?.action === "rolled back" || last?.action === "blocked";
    let action: Entry["action"],
      after = before;
    if (request === "rollback") {
      if (!last || (last.action !== "repaired" && last.action !== "reused"))
        throw Error("No mapping repair is active.");
      after = original;
      action = "rolled back";
    } else if (!safe || locked) {
      action = "blocked";
    } else {
      after = target;
      action = lesson ? "reused" : diagnosis.finding ? "repaired" : "healthy";
    }
    const entry: Entry = {
      runId: randomUUID(),
      at,
      source,
      cause,
      revision,
      scenario,
      action,
      before,
      after,
      countBefore: prior.complete,
      countAfter: runPipeline(after, scenario).complete,
      lessonRun: action === "reused" ? lesson!.runId : null,
      next:
        action === "blocked" || action === "rolled back"
          ? "Keep the sandbox paused for operator review."
          : "Recheck on the next UTC hour.",
    };
    db.prepare("INSERT INTO runs VALUES (?,?,?)").run(
      scope,
      slot,
      JSON.stringify(entry),
    );
    db.exec("COMMIT");
    return { ...entry, replayed: false };
  } finally {
    db.close();
  }
}

export function hourlyChecks(now = new Date()) {
  return [
    cycle("hiring", "renamed", "check", now, "schedule"),
    cycle("support", "normal", "check", now, "schedule"),
  ];
}

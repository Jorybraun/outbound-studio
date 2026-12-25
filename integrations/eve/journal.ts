import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { type Scenario } from "../../app/preview/pipeline/tools";
import { diagnose } from "./monitor";

const path = "evidence/eve-monitor.sqlite3";

type Cause = "schedule" | "tool";

// One local installation, one fixed path. The caller cannot select a database.
export function monitor(source: string, scenario: Scenario, cause: Cause) {
  const check = diagnose(source, scenario);
  const run = {
    runId: randomUUID(),
    at: new Date().toISOString(),
    cause,
    ...check,
  };
  mkdirSync("evidence", { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 3000;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS work (run_id TEXT PRIMARY KEY, scope TEXT, payload TEXT);
      CREATE TABLE IF NOT EXISTS lessons (
        scope TEXT, revision TEXT, lesson TEXT, first_run TEXT,
        PRIMARY KEY(scope, revision, lesson)
      );
    `);
    const learned =
      check.lesson !== null &&
      db
        .prepare("INSERT OR IGNORE INTO lessons VALUES (?, ?, ?, ?)")
        .run(check.scope, check.revision, check.lesson, run.runId).changes ===
        1;
    db.prepare("INSERT INTO work VALUES (?, ?, ?)").run(
      run.runId,
      check.scope,
      JSON.stringify(run),
    );
    db.exec("COMMIT");
    return { ...run, learned };
  } finally {
    db.close(); // An uncommitted transaction rolls back on close.
  }
}

export function recent(source: string) {
  const scope = "fixtures/v1/" + source;
  if (!existsSync(path)) return { scope, work: [], lessons: [] };
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const work = db
      .prepare(
        `
      SELECT run_id AS runId, json_extract(payload, '$.at') AS at,
        json_extract(payload, '$.cause') AS cause, json_extract(payload, '$.revision') AS revision,
        json_extract(payload, '$.result') AS result, json_extract(payload, '$.next') AS next
      FROM work WHERE scope = ? ORDER BY rowid DESC LIMIT 10
    `,
      )
      .all(scope);
    const lessons = db
      .prepare(
        `
      SELECT revision, lesson, first_run AS firstRun
      FROM lessons WHERE scope = ? ORDER BY rowid DESC LIMIT 10
    `,
      )
      .all(scope);
    return { scope, work, lessons };
  } finally {
    db.close();
  }
}

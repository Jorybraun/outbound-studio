import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { Book } from "./book";

test("the hourly check records one plan a day and one receipt per UTC hour across restarts", () => {
  const cwd = process.cwd();
  process.chdir(mkdtempSync(join(tmpdir(), "studio-hour-")));
  try {
    const time = new Date("2026-01-02T00:30:00Z");
    const b = new Book("daily", join(process.cwd(), "evidence"));
    assert.equal(b.tick(time).replayed, false);
    b.close();
    const resumed = new Book("daily", join(process.cwd(), "evidence"));
    assert.equal(resumed.tick(time).replayed, true);
    assert.equal(
      resumed.tick(new Date("2026-01-02T01:00:00Z")).replayed,
      false,
    );
    assert.equal(resumed.history().length, 3);
    assert.equal(
      resumed.history().filter((r) => r.job.startsWith("day/")).length,
      1,
    );
    resumed.close();
  } finally {
    process.chdir(cwd);
  }
});
test("CLI moves a saved flow through offline Eve, static review and restart without live model access", () => {
  const cwd = mkdtempSync(join(tmpdir(), "studio-cli-"));
  const script = join(process.cwd(), "cli.ts");
  const run = (...args: string[]) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--import",
          require.resolve("tsx"),
          script,
          ...args,
          "--fixture-dir",
          join(cwd, "evidence"),
        ],
        {
          cwd,
          encoding: "utf8",
          stdio: "pipe",
          env: { ...process.env, STUDIO_EVE_MODEL: "", TSX_DISABLE_CACHE: "1" },
        },
      ),
    );
  assert.throws(
    () => run("history", "--workspace", "sample"),
    /Only offline fixtures/,
  );
  assert.throws(
    () => run("cycle", "mission.json", "--allow-specialists", "mission"),
    /Specialist dispatch requires/,
  );
  assert.throws(
    () => run("cycle", "mission.json", "--allow-boards", "all"),
    /Use a registry fingerprint/,
  );
  assert.throws(
    () => run("cycle", "mission.json", "--allow-repair"),
    /Recovery requires/,
  );
  assert.throws(
    () => run("cycle", "mission.json", "--allow-rewrite"),
    /Step edits require/,
  );
  assert.throws(() => run("rewrite-report", "--allow-model"), /Omit flags/);
  assert.throws(() => run("inspect-edit", "1234"), /Supply a recovery case/);
  assert.throws(() => run("recovery-report", "--allow-model"), /Omit flags/);
  assert.throws(
    () => run("cycle", "mission.json", "--allow-factory", "--allow-model"),
    /Software repair requires/,
  );
  assert.throws(
    () => run("supervise", "mission.json", "--allow-factory", "--review-code"),
    /Software repair requires/,
  );
  assert.throws(() => run("inspect-patch", "1234"), /Supply a recovery case/);
  assert.throws(() => run("stop-patch", "1234"), /Supply a recovery case/);
  assert.throws(() => run("factory-report", "--allow-model"), /Omit flags/);
  assert.throws(
    () => run("cycle", "mission.json", "--allow-director", "--allow-model"),
    /Daily plans require/,
  );
  assert.throws(
    () =>
      run(
        "supervise",
        "mission.json",
        "--allow-director",
        "--allow-specialists",
        "mission",
      ),
    /Daily plans require/,
  );
  assert.throws(() => run("daily-report", "--allow-model"), /Omit flags/);
  assert.throws(() => run("people-example", "--allow-model"), /Omit flags/);
  assert.throws(
    () => run("apply-roles", "mission.json", "choices.json", "--allow-model"),
    /without permission flags/,
  );
  assert.throws(() => run("audiences-report", "--allow-model"), /Omit flags/);
  assert.throws(
    () => run("cycle", "mission.json", "--work-log"),
    /Use --work-log with supervise only/,
  );
  const result = run("demo");
  assert.equal(result.execution.decision.status, "review");
  assert.equal(result.execution.notes.length, 3);
  assert.equal(result.execution.notes[0].called[0], "role_source");
  const graph = run("candidate", result.experiment);
  writeFileSync(join(cwd, "flow.json"), JSON.stringify(graph));
  const report = run("check", "flow.json");
  assert.equal(report.summary.companies, 2400);
  assert.equal(report.summary.counts.review, result.assigned);
  const id = report.reviewExamples[0];
  const sample = run("rehearse", "flow.json", id);
  assert.equal(sample.decision.status, "review");
  assert.deepEqual(sample.notes, result.execution.notes);
  assert.equal(run("review", result.experiment, id).status, "review");
  assert.ok(
    run("history").some((r: { action: string }) => r.action === "plan ready"),
  );
  assert.throws(
    () => run("execute", "flow.json", id),
    /Model access is disabled/,
  );
  assert.throws(
    () => run("plan", "brief.txt", "--allow-model"),
    /Model access is disabled/,
  );
  assert.throws(
    () => run("check", "flow.json", "--cohort", "private.json"),
    /own workspace/,
  );
});

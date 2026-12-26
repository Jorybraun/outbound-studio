import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import {
  writeFileSync,
  readFileSync,
  lstatSync,
  symlinkSync,
  renameSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dailyFixture, atHour } from "./daily-drill";
import { LocalLog, followSupervisor } from "./watch-file";
import { readWatch, watchDrill } from "./watch-drill";
import { watchSchema } from "../../app/agents/watch";
import snapshot from "../../app/agents/example-daily.json";
import { runFiles } from "./supervise";

test("the active operator publishes only validated daily aggregates then seals the file on clean shutdown", async () => {
  const { receipts, running, stopped } = await watchDrill();
  assert.deepEqual(
    receipts.map((e) => e.seq),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    receipts.map((e) => e.report.daily?.days[0].completed),
    [1, 1, 1, 2, 2],
  );
  assert.equal(new Set(receipts.map((e) => e.session)).size, 1);
  assert.equal(stopped.session, running.session);
  assert.equal(stopped.seq, 6);
  assert.equal(stopped.state, "stopped");
  assert.equal(running.state, "running");
  assert.deepEqual(running.report, { ...snapshot, mode: "local" });
  assert.deepEqual(stopped.report, running.report);
  assert.doesNotMatch(
    JSON.stringify(receipts),
    /Example Manager|Sample Systems|firm-|\.invalid|fixture\/offline|\.sqlite|fictional-|{{/i,
  );
  assert.equal(
    watchSchema.safeParse({ ...running, report: snapshot }).success,
    false,
  );
  assert.equal(
    watchSchema.safeParse({ ...running, raw: "secret" }).success,
    false,
  );
});
test("export cannot follow an indirect root, overwrite a substituted file or disclose a replacement path", async () => {
  const f = dailyFixture(),
    book = f.open();
  try {
    await runFiles(book, f.file, { now: atHour(1) });
    const indirect = join(f.dir, "redirect");
    symlinkSync(f.dir, indirect);
    assert.throws(() => new LocalLog(indirect), /Invalid/);
    const log = new LocalLog(f.dir);
    log.publish(book, "running");
    assert.equal(statSync(log.path).mode & 0o077, 0);
    assert.equal(statSync(join(log.path, "..")).mode & 0o077, 0);
    const before = readWatch(log);
    log.publish(book, "running");
    assert.equal(readWatch(log).seq, before.seq + 1);
    const other = log.path + ".saved";
    renameSync(log.path, other);
    const saved = readFileSync(other, "utf8");
    symlinkSync(other, log.path);
    assert.throws(() => log.publish(book, "stopped"), /moved or replaced/);
    assert.ok(lstatSync(log.path).isSymbolicLink());
    assert.equal(readFileSync(other, "utf8"), saved);
    const second = new LocalLog(f.dir);
    second.publish(book, "stopped");
    assert.notEqual(readWatch(second).session, before.session);
    assert.throws(() => second.publish(book, "running"), /closed/);
  } finally {
    book.close();
  }
});
test("a corrupted configuration marks the log blocked and a validated recovery resumes monitoring with no grant", async () => {
  const f = dailyFixture(),
    book = f.open(),
    log = new LocalLog(f.dir);
  const original = readFileSync(f.file);
  const stop = new AbortController();
  const timeout = setTimeout(() => stop.abort(), 5000);
  const states: string[] = [];
  try {
    await followSupervisor(
      log,
      book,
      f.file,
      { now: atHour(1) },
      stop.signal,
      () => {
        states.push(readWatch(log).state);
        if (states.length === 1) writeFileSync(f.file, "{");
        else if (states.length === 2) writeFileSync(f.file, original);
        else stop.abort();
      },
      15,
    );
    assert.deepEqual(states, ["running", "blocked", "running"]);
    const final = readWatch(log);
    assert.equal(final.state, "stopped");
    assert.equal(final.report.sessions, 0);
    assert.equal(final.report.allowance?.used, 0);
  } finally {
    clearTimeout(timeout);
    book.close();
  }
});
test(
  "the CLI opt-in emits an aggregate file and records SIGTERM as a clean supervisor stop",
  { timeout: 25000 },
  async () => {
    const { spawn } = await import("node:child_process");
    const { mkdirSync, readdirSync, copyFileSync } = await import("node:fs");

    const f = dailyFixture();
    const cwd = join(f.dir, "test-project", "integrations", "eve");
    // Run an isolated copy to avoid touching the operator's normal database.
    for (const part of [
      "integrations/eve",
      "app/agents",
      "app/preview/pipeline",
    ]) {
      const from = join(__dirname, "../..", part),
        dest = join(f.dir, "test-project", part);
      mkdirSync(dest, { recursive: true });
      for (const name of readdirSync(from)) {
        if (name.endsWith(".ts") && !name.endsWith(".test.ts"))
          copyFileSync(join(from, name), join(dest, name));
      }
    }
    symlinkSync(join(__dirname, "node_modules"), join(cwd, "node_modules"));
    symlinkSync(
      join(__dirname, "../../node_modules"),
      join(f.dir, "test-project/node_modules"),
    );
    const child = spawn(
      process.execPath,
      [
        "--import",
        require.resolve("tsx"),
        "cli.ts",
        "supervise",
        f.file,
        "--work-log",
      ],
      {
        cwd,
        env: { PATH: process.env.PATH, TSX_DISABLE_CACHE: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const exit = new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(code));
    });
    let output = "",
      info = "";
    child.stderr.on("data", (v) => (info += v));
    child.stdout.on("data", (v) => {
      output += v;
      if (!child.killed && output.includes('"phase"')) child.kill("SIGTERM");
    });
    const timeout = setTimeout(() => child.kill("SIGKILL"), 17500);
    try {
      const code = await exit;
      assert.equal(code, 0);
      const file = info.split("\n").find((s) => s.endsWith("/activity.json"))!;
      assert.ok(
        realpathSync(file).startsWith(
          join(realpathSync(cwd), "evidence", "work-log-"),
        ),
      );
      const frame = watchSchema.parse(JSON.parse(readFileSync(file, "utf8")));
      assert.equal(frame.seq, 2);
      assert.equal(frame.state, "stopped");
      assert.equal(frame.report.sessions, 0);
      assert.equal(frame.report.allowance!.used, 0);
    } finally {
      clearTimeout(timeout);
      if (child.exitCode === null && !child.signalCode) child.kill("SIGTERM");
    }
  },
);

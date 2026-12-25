import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { diagnose } from "./monitor";
import { monitor, recent } from "./journal";
import {
  runPipeline,
  starter,
  validate,
} from "../../app/preview/pipeline/tools";
import { sources } from "../../app/preview/pipeline/sources";
import catalogTool from "./studio_catalog";
import previewTool from "./studio_preview";
import monitorTool from "./studio_monitor";
import watch from "./studio_watch";

test("load the Eve tools and schedule without a provider session", () => {
  for (const tool of [catalogTool, previewTool, monitorTool, watch])
    assert.ok(tool);
});
test("field repairs match the healthy control and never modify a gate", () => {
  for (const s of sources) {
    const ok = diagnose(s.id, "normal");
    const broken = diagnose(s.id, "renamed");
    assert.equal(ok.result, "healthy");
    assert.equal(broken.result, "review");
    assert.equal(broken.before, 0);
    assert.equal(broken.after, ok.before);
    assert.equal(broken.proposal?.binding, broken.finding?.observed);
    assert.deepEqual(broken.proposal?.stages, broken.original.stages);
    const pipeline = starter(s);
    const result = runPipeline(pipeline);
    assert.equal(result.stops.size + result.complete, result.rows.length);
    for (const { id, optional } of s.checks) {
      if (optional) continue;
      assert.throws(() =>
        validate({
          ...pipeline,
          stages: pipeline.stages.map((stage) => ({
            ...stage,
            rules: stage.rules.filter((r) => r !== id),
          })),
        }),
      );
      assert.equal(
        result.stages.at(-1)!.passed.some((row) => row.failed.includes(id)),
        false,
      );
    }
  }
  assert.throws(() => diagnose("unknown", "renamed"));
});
test("two rehearsals retain one scoped lesson and distinct run IDs", () => {
  const cwd = process.cwd();
  try {
    process.chdir(mkdtempSync(join(tmpdir(), "studio-monitor-test-")));
    const a = monitor("hiring", "renamed", "schedule"),
      b = monitor("hiring", "renamed", "schedule");
    assert.equal(a.learned, true);
    assert.equal(b.learned, false);
    assert.notEqual(a.runId, b.runId);
    assert.equal(recent("hiring").work.length, 2);
    assert.equal(recent("hiring").lessons.length, 1);
    assert.equal(recent("support").work.length, 0);
  } finally {
    process.chdir(cwd);
  }
});

import { cycle, sandboxHistory, hourlyChecks } from "./sandbox";
import sandboxTool from "./studio_sandbox";

test("the isolated schedule repairs, reuses evidence and respects rollback", () => {
  const cwd = process.cwd();
  try {
    process.chdir(mkdtempSync(join(tmpdir(), "studio-shadow-test-")));
    assert.ok(sandboxTool);
    const tick = (hour: number, action: "check" | "rollback" = "check") =>
      cycle("hiring", "renamed", action, new Date(Date.UTC(2026, 0, 1, hour)));
    const a = tick(8);
    assert.equal(a.action, "repaired");
    assert.equal(a.countBefore, 0);
    assert.equal(a.countAfter, diagnose("hiring", "normal").before);
    assert.notEqual(a.before.binding, a.after.binding);
    assert.deepEqual(a.before.stages, a.after.stages);
    assert.equal(tick(8).runId, a.runId);
    const b = tick(9);
    assert.equal(b.action, "reused");
    assert.equal(b.countBefore, a.countAfter);
    assert.equal(b.lessonRun, a.runId);
    assert.equal(sandboxHistory("hiring").work.length, 2);
    assert.equal(sandboxHistory("support").work.length, 0);
    assert.equal(cycle("support", "normal").action, "healthy");
    const rollback = tick(10, "rollback");
    assert.deepEqual(rollback.after, a.before);
    assert.equal(tick(11).action, "blocked");
    assert.equal(tick(12).countAfter, 0);
    assert.equal(recent("hiring").work.length, 0);
    assert.throws(() => cycle("unknown", "normal"));
  } finally {
    process.chdir(cwd);
  }
});

test("each scheduled check distinguishes fresh work from a replay", () => {
  const cwd = process.cwd();
  try {
    process.chdir(mkdtempSync(join(tmpdir(), "studio-watch-test-")));
    const now = new Date(Date.UTC(2026, 0, 1, 11));
    const first = hourlyChecks(now);
    assert.deepEqual(
      first.map((e) => e.action),
      ["repaired", "healthy"],
    );
    assert.ok(first.every((e) => e.cause === "schedule"));
    assert.ok(hourlyChecks(now).every((e) => e.replayed));
    const next = hourlyChecks(new Date(+now + 3600000));
    assert.equal(next[0].lessonRun, first[0].runId);
    assert.equal(sandboxHistory("support").work.length, 2);
  } finally {
    process.chdir(cwd);
  }
});

import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Book } from "./book";
import { demoAuthor } from "./demo";
import { status } from "./mission";
import { drill, drillConfig, drillFeed } from "./mission-drill";
import { assignArm } from "./outcomes";
import { supervise } from "./supervise";

test(
  "one supervisor recovers broken files, wakes for receipts and holds, then shuts down cleanly",
  {
    timeout: 45_000,
  },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-supervise-"));
    const mission = join(dir, "mission.json");
    const signals = join(dir, "signals.json");
    const observations = join(dir, "observations.json");
    const batch = drillFeed(1);
    const rows = batch.rows
      .filter(
        (row) =>
          row.owner &&
          Object.values(row.evidence).every((e) => e.status === "verified"),
      )
      .slice(0, 160);
    assert.equal(rows.length, 160);
    const now = new Date(batch.asOf);
    const saveFeed = () =>
      writeFileSync(signals, JSON.stringify({ ...batch, rows }));
    writeFileSync(mission, JSON.stringify(drillConfig));
    writeFileSync(signals, "{");
    writeFileSync(observations, "[]");

    const book = new Book(drillConfig.workspace, dir);
    const stop = new AbortController();
    const phases: string[] = [];
    const expected = [
      "source blocked",
      "controller blocked",
      "observations blocked",
      "observing",
      "observing",
      "observing",
    ];
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      stop.abort();
    }, 30_000);
    try {
      // Change the actual files on each report, without sleeping or invoking
      // another cycle ourselves. The controller sees a single fixed UTC hour.
      await supervise(
        book,
        mission,
        { now, model: demoAuthor() },
        stop.signal,
        (report) => {
          const phase =
            "phase" in report ? String(report.phase) : "missing phase";
          const index = phases.length;
          phases.push(phase);
          if (phase !== expected[index]) return stop.abort();
          switch (index) {
            case 0:
              writeFileSync(mission, "{");
              break;
            case 1:
              writeFileSync(mission, JSON.stringify(drillConfig));
              saveFeed();
              writeFileSync(observations, "[");
              break;
            case 2:
              writeFileSync(observations, "[]");
              break;
            case 3: {
              const campaign = status(book, now)!.trials[0].id;
              const companyId = rows[0].id;
              const receipts = [
                {
                  id: "manual-contact",
                  companyId,
                  arm: assignArm(campaign, companyId),
                  kind: "contacted",
                  at: batch.asOf,
                },
              ];
              writeFileSync(
                observations,
                JSON.stringify([{ campaign, receipts }]),
              );
              break;
            }
            case 4:
              rows[1].evidence.hold.status = "blocked";
              rows[2].evidence.policy.status = "unknown";
              saveFeed();
              break;
            case 5:
              stop.abort();
          }
        },
        20,
      );
    } finally {
      clearTimeout(deadline);
      stop.abort();
      book.close();
    }
    assert.equal(timedOut, false, "Supervisor exceeded its recovery deadline");
    assert.deepEqual(phases, expected);

    const resumed = new Book(drillConfig.workspace, dir);
    try {
      const state = status(resumed, now)!;
      assert.equal(state.sessions, 1);
      assert.equal(state.trials.length, 1);
      assert.equal(
        state.work.filter((entry) => entry.action === "experiment registered")
          .length,
        1,
      );
      const id = state.trials[0].id;
      const review = resumed.inspect(id, resumed.snapshot(id));
      assert.equal(
        review.find((r) => r.companyId === rows[0].id)?.status,
        "contacted",
      );
      assert.equal(
        review.find((r) => r.companyId === rows[1].id)?.status,
        "held",
      );
      assert.equal(
        review.find((r) => r.companyId === rows[2].id)?.status,
        "held",
      );
      const token = resumed.acquire();
      assert.ok(token, "Shutdown must release the controller lease");
      resumed.release(token);
    } finally {
      resumed.close();
    }
  },
);

test(
  "the two-wave Eve drill reuses the exact winner and quarantines dependent drafts on correction",
  {
    timeout: 90_000,
  },
  async () => {
    const { first, next, correction, activity } = await drill();
    const example = (await import("../../app/agents/example-activity.json"))
      .default;
    assert.deepEqual(activity, example);
    assert.doesNotMatch(
      JSON.stringify(activity),
      /fixture\/|Example owner|C-000|Systems 00|\.sqlite|{{opening}}/,
    );
    assert.ok(first.assigned >= 60 && next.assigned >= 60);
    assert.notEqual(first.campaign, next.campaign);
    assert.notEqual(first.baseline, first.candidate);
    assert.equal(next.decision, "B");
    assert.equal(next.baseline, first.candidate);
    assert.ok(next.availableDrafts > 0);
    assert.equal(correction.phase, "lesson revoked");
    assert.equal(correction.baseline, first.baseline);
    assert.equal(correction.availableDrafts, 0);
    assert.equal(correction.sessions, 2);
    assert.equal(first.researchSteps, 3);
    assert.equal(next.researchSteps, 3);
    assert.equal(correction.visibleResearchSteps, 0);
    assert.equal(activity.allowance?.used, 6);
    for (const round of activity.rounds) {
      assert.equal(round.research?.completed, 1);
      assert.equal(round.research?.available, 0);
      assert.equal(round.research?.pending, 0);
    }
  },
);

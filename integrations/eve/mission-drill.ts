import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mockModel } from "eve/evals";
import { Book } from "./book";
import { examples, compile, type Graph } from "./graph";
import { assignArm, type Receipt } from "./outcomes";
import { type Mission, status } from "./mission";
import { report } from "./mission-report";
import { runFiles, readPackets } from "./supervise";
import { demoSpecialist } from "./demo";

export const drillConfig: Mission = {
  format: "studio.mission/v1",
  workspace: "fictional-drill",
  objective:
    "Test whether a short introduction improves qualified conversations without additional opt-outs.",
  days: 7,
  maxAgeHours: 72,
  maxPlanningSessions: 2,
  model: "fixture/offline",
  tools: ["role_source", "team_owner", "company_profile"],
  source: { id: "example-hiring", openingAliases: ["job_title"] },
};

const first = "2026-01-02T00:00:00.000Z";
const second = "2026-01-10T00:00:00.000Z";
export function drillFeed(batch: number) {
  const feed = examples();
  const asOf = batch === 1 ? first : second;
  const rows = feed.rows.map(({ opening, ...row }) => {
    const evidence = Object.fromEntries(
      Object.entries(row.evidence).map(([key, e]) => [
        key,
        { ...e, observedAt: asOf },
      ]),
    );
    return {
      ...row,
      id: "B" + batch + "-" + row.id,
      evidence,
      job_title: opening,
    };
  });
  return { ...feed, asOf, rows: [...rows, rows[0]] };
}

// The scripted model exercises the same Eve APIs, prompts and tool checks as
// an authorized host. A second proposal is possible only after a retained win.
function author() {
  let revision = "";
  return mockModel(({ toolResults }) => {
    if (!toolResults.length) return { toolCalls: [{ name: "read_context" }] };
    if (toolResults.length === 1) {
      const { baseline, lessons } = toolResults[0].output as {
        baseline: Graph;
        lessons: { decision: string; revisionB: string }[];
      };
      const next = structuredClone(baseline);
      const draft = next.nodes.find((n) => n.kind === "draft")!;
      if (lessons.length) {
        const learned = lessons.at(-1)!;
        if (
          learned.decision !== "B" ||
          learned.revisionB !== compile(baseline).revision
        )
          return "No verified winner.";
        draft.body =
          "Hi {{owner}}, would a brief engineering profile tailored to {{company}} help with your {{opening}} search?";
      } else {
        draft.body =
          "Hi {{owner}}, would two profiles for the {{opening}} role at {{company}} be helpful?";
      }
      revision = compile(next).revision;
      const hypothesis = lessons.length
        ? "Test tailoring after the shorter introduction worked."
        : "A shorter introduction should increase qualified responses.";
      return {
        toolCalls: [
          {
            name: "compare_graph",
            input: { workflow: JSON.stringify(next), hypothesis },
          },
        ],
      };
    }
    if (toolResults.length === 2)
      return { toolCalls: [{ name: "select_revision", input: { revision } }] };
    return "Ready for review.";
  });
}

// Receipts below exist only in a disposable fixture store. Never open the
// operator's real database for a demonstration.
export async function drill() {
  const dir = mkdtempSync(join(tmpdir(), "studio-drill-"));
  const file = join(dir, "mission.json"),
    feed = join(dir, "signals.json"),
    evidence = join(dir, "observations.json");
  writeFileSync(
    file,
    JSON.stringify({
      ...drillConfig,
      specialistSessions: { total: 12, daily: 6 },
    }),
  );
  writeFileSync(feed, JSON.stringify(drillFeed(1)));
  writeFileSync(evidence, "[]");
  async function check(at: string) {
    const book = new Book(drillConfig.workspace, dir);
    const now = new Date(at);
    try {
      const result = await runFiles(book, file, {
        model: author(),
        now,
        specialists: { scope: "mission", model: demoSpecialist() },
      });
      const state = status(book, now)!;
      const latest = state.trials.at(-1);
      if (!latest) throw Error("Drill did not register an experiment.");
      const plan = book.get(latest.id);
      const drafts = book
        .inspect(plan.id, book.snapshot(plan.id))
        .filter((r) => r.draft).length;
      const packet = readPackets(
        book,
        file,
        plan.experiment.companyIds[0],
        now,
      );
      const steps = "notes" in packet && packet.notes ? packet.notes.length : 0;
      if (result.phase === "observing" && steps !== 3)
        throw Error("The assigned research chain did not complete.");
      if (result.phase === "lesson revoked" && steps)
        throw Error("A revoked research packet remained visible.");
      return {
        result,
        state,
        plan,
        drafts,
        steps,
        activity: report(book, "example"),
      };
    } finally {
      book.close();
    }
  }
  const one = await check(first);
  const { id, experiment } = one.plan;
  const receipts: Receipt[] = [];
  const contacted = { A: 0, B: 0 };
  for (const companyId of experiment.companyIds) {
    const arm = assignArm(id, companyId);
    const contact: Receipt = {
      id: "sent-" + companyId,
      companyId,
      arm,
      kind: "contacted",
      at: "2026-01-03T00:00:00Z",
    };
    receipts.push(contact);
    if (++contacted[arm] <= (arm === "B" ? 23 : 5))
      receipts.push({
        ...contact,
        id: "reply-" + companyId,
        kind: "qualified",
        at: "2026-01-04T00:00:00Z",
      });
  }
  writeFileSync(evidence, JSON.stringify([{ campaign: id, receipts }]));
  writeFileSync(feed, JSON.stringify(drillFeed(2)));
  const two = await check(second);
  if (
    two.plan.id === id ||
    two.plan.experiment.revisionA !== experiment.revisionB
  )
    throw Error("No verified redesign.");
  const before = two.state;
  const bad = receipts.findLast(
    (r) => r.arm === "B" && r.kind === "contacted",
  )!;
  receipts.push({
    ...bad,
    id: "correction",
    kind: "opt_out",
    at: "2026-01-04T01:00:00Z",
  });
  writeFileSync(evidence, JSON.stringify([{ campaign: id, receipts }]));
  const corrected = await check("2026-01-10T01:00:00Z");
  if (corrected.result.phase !== "lesson revoked" || corrected.drafts !== 0)
    throw Error("Rollback did not quarantine drafts.");
  return {
    mode: "Offline drill with scripted Eve and fictional outcomes. No buyer results.",
    first: {
      campaign: id,
      researchSteps: one.steps,
      assigned: experiment.companyIds.length,
      metrics: one.state.latest,
      baseline: experiment.revisionA,
      candidate: experiment.revisionB,
    },
    next: {
      campaign: two.plan.id,
      researchSteps: two.steps,
      assigned: two.plan.experiment.companyIds.length,
      baseline: two.plan.experiment.revisionA,
      decision: before.results[0].decision,
      availableDrafts: two.drafts,
    },
    correction: {
      phase: corrected.state.phase,
      visibleResearchSteps: corrected.steps,
      baseline: corrected.state.baseline,
      availableDrafts: corrected.drafts,
      sessions: corrected.state.sessions,
    },
    activity: corrected.activity,
    work: corrected.state.work,
  };
}

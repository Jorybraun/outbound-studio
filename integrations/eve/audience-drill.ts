import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockModel } from "eve/evals";
import { type Audiences } from "../../app/agents/audiences";
import { Book, type Campaign } from "./book";
import { demoSpecialist } from "./demo";
import { evidenceKeys, type Cohort, type Graph } from "./graph";
import { type Mission, status } from "./mission";
import { report } from "./mission-report";
import { assignArm, type Receipt } from "./outcomes";
import { runFiles } from "./supervise";

export const waveTime = (i: number) =>
  new Date(Date.UTC(2026, 0, 2 + (i - 1) * 8));
export const focusLabel = "Private fixture category";
export const audienceConfig: Mission = {
  format: "studio.mission/v1",
  workspace: "fictional-audiences",
  objective:
    "Improve qualified conversations without sacrificing the other audience. Test an evidence-led introduction.",
  days: 7,
  maxAgeHours: 48,
  maxPlanningSessions: 4,
  model: "fixture/offline",
  tools: ["role_source", "team_owner", "company_profile"],
  source: { id: "fictional-roles", openingAliases: [] },
  specialistSessions: { daily: 60, total: 120 },
  audienceTest: { segments: [focusLabel] },
};

export function audienceFeed(wave: number, eligible = 480): Cohort {
  const asOf = waveTime(wave).toISOString();
  const rows = Array.from({ length: eligible + 4 }, (_, i) => ({
    id: "F-" + wave + "-" + i,
    company: "Imaginary systems " + wave + "-" + i,
    opening: "Deployment engineer",
    segment: i % 2 ? "Unlisted fixture category" : focusLabel,
    owner: "Fictional manager " + i,
    evidence: Object.fromEntries(
      evidenceKeys.map((rule) => [
        rule.id,
        {
          status:
            rule.id === "hold" && i >= eligible
              ? ("blocked" as const)
              : ("verified" as const),
          source: "example.invalid/" + rule.id + "/" + i,
          observedAt: asOf,
        },
      ]),
    ),
  }));
  return { format: "studio.cohort/v1", asOf, rows };
}

export type Context = {
  baseline: Graph;
  lessons: { decision: string; audiences?: Audiences }[];
  mission: { audiences: { eligible: { focus: number; rest: number } } };
};
export function proposalFor(revise = false) {
  return {
    hypothesis: revise
      ? "Testing ownership evidence for the weaker audience may improve qualification."
      : "Two tailored research paths may improve qualified conversations per assignment.",
    focus: {
      name: "Check deployment scope",
      purpose:
        "Cite one detail from the opening about production work, or say which detail is missing.",
      output: "Scope evidence",
      tools: ["role_source" as const],
      subject: "{{opening}} scope",
      body: revise
        ? "Hi {{owner}}, would two deployment examples help you assess candidates for {{opening}}?"
        : "Hi {{owner}}, would a deployment example help with the {{opening}} search at {{company}}?",
    },
    rest: {
      name: revise ? "Check hiring ownership" : "Check company context",
      purpose: revise
        ? "Verify the hiring lead against the team brief and flag any conflicting evidence."
        : "Identify the company context behind the team brief and note any uncertainty.",
      output: revise ? "Ownership check" : "Company context",
      tools: revise
        ? ["team_owner" as const, "role_source" as const]
        : ["company_profile" as const],
      subject: "{{company}} hiring",
      body: revise
        ? "Hi {{owner}}, are you the right person to review profiles for {{opening}} at {{company}}?"
        : "Hi {{owner}}, would you like an engineer profile relevant to {{company}}?",
    },
  };
}

// This script must observe the first result before changing its second path.
// The planner receives aggregate outcomes. It cannot choose the assignments.
export function audienceAuthor(choose?: (context: Context) => object) {
  return mockModel(({ toolResults }) => {
    if (!toolResults.length) return { toolCalls: [{ name: "read_context" }] };
    if (toolResults.length === 1) {
      const context = toolResults[0].output as Context;
      const previous = context.lessons.at(-1);
      if (
        !choose &&
        previous &&
        (previous.decision !== "inconclusive" ||
          previous.audiences?.guard !== "reversal" ||
          previous.audiences.rest.A.qualified *
            previous.audiences.rest.B.assigned <=
            previous.audiences.rest.B.qualified *
              previous.audiences.rest.A.assigned)
      )
        return "No supported reason to revise this path.";
      return {
        toolCalls: [
          {
            name: "compare_graph",
            input: choose ? choose(context) : proposalFor(!!previous),
          },
        ],
      };
    }
    if (toolResults.length === 2) {
      const { revision } = toolResults[1].output as { revision?: string };
      if (!revision) return "No approved graph.";
      return { toolCalls: [{ name: "select_revision", input: { revision } }] };
    }
    return "Experiment prepared.";
  });
}

export function audienceFixture() {
  const dir = mkdtempSync(join(tmpdir(), "studio-audiences-"));
  const file = join(dir, "mission.json");
  const save = (name: string, data: unknown) =>
    writeFileSync(join(dir, name + ".json"), JSON.stringify(data), {
      mode: 0o600,
    });
  save("mission", audienceConfig);
  save("signals", audienceFeed(1));
  save("observations", []);
  return {
    dir,
    file,
    save,
    open: () => new Book(audienceConfig.workspace, dir),
  };
}

export function sampleOutcomes(
  plan: Campaign,
  source: Cohort,
  mode: "reversal" | "clear" | "coverage" | "harm" = "reversal",
) {
  const reference = new Map(source.rows.map((row) => [row.id, row.segment]));
  const start = Date.parse(plan.experiment.startedAt);
  const receipts: Receipt[] = [];
  const order = new Map<string, number>();
  for (const companyId of plan.experiment.companyIds) {
    const arm = assignArm(plan.id, companyId);
    const focus = reference.get(companyId) === focusLabel;
    const key = arm + focus;
    const i = order.get(key) ?? 0;
    order.set(key, i + 1);
    if (mode === "coverage" && !focus && arm === "A" && i % 3 === 0) continue;
    const contact = {
      id: "attempt-" + companyId,
      companyId,
      arm,
      kind: "contacted" as const,
      at: new Date(start + 86400000).toISOString(),
    };
    receipts.push(contact);
    const threshold = focus
      ? arm === "B"
        ? 9
        : 1
      : mode === "reversal"
        ? arm === "B"
          ? 1
          : 3
        : arm === "B"
          ? 6
          : 2;
    if (i % 10 < threshold)
      receipts.push({
        ...contact,
        id: "qualified-" + companyId,
        kind: "qualified",
        at: new Date(start + 2 * 86400000).toISOString(),
      });
    if (
      mode === "harm" &&
      ((focus && arm === "A" && i >= 10 && i < 15) ||
        (!focus && arm === "B" && i === 6))
    )
      receipts.push({
        ...contact,
        id: "wrong-" + companyId,
        kind: "wrong_team",
        at: new Date(start + 3 * 86400000).toISOString(),
      });
  }
  return [{ campaign: plan.id, receipts }];
}

export async function audienceDrill() {
  const fixture = audienceFixture();
  for (const wave of [1, 2]) {
    const book = fixture.open(),
      now = waveTime(wave);
    try {
      const result = await runFiles(book, fixture.file, {
        now,
        model: audienceAuthor(),
        specialists: { scope: "mission", model: demoSpecialist() },
      });
      const state = status(book, now);
      if (
        result.phase !== "observing" ||
        state?.trials.length !== wave ||
        result.research?.state !== "completed"
      )
        throw Error("Split experiment did not open. " + result.phase);
      if (wave === 2) return report(book, "example");
      const plan = book.get(state.trials[0].id);
      fixture.save(
        "observations",
        sampleOutcomes(plan, book.snapshot(plan.id)),
      );
      fixture.save("signals", audienceFeed(2));
    } finally {
      book.close();
    }
  }
  throw Error("No second wave.");
}

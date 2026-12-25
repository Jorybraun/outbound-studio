import { activitySchema, type Activity } from "../../app/agents/activity";
import { Book } from "./book";
import { status } from "./mission";

const compact = (id: string) => id.slice(0, 10);
function counts({
  assigned,
  contacted,
  qualified,
  optOuts,
  wrongTeam,
  hardBounces,
  contaminated,
}: ReturnType<Book["outcome"]>["arms"]["A"]) {
  return {
    assigned,
    contacted,
    qualified,
    optOuts,
    wrongTeam,
    hardBounces,
    contaminated,
  };
}
// Build from permitted scalar fields. Never serialize the private log or the
// cohort itself into the copy opened in Studio.
export function report(book: Book, mode: Activity["mode"] = "local") {
  const saved = book.standing() as { lastCheck?: string } | null;
  if (!saved?.lastCheck)
    throw Error("Run the mission before exporting a report.");
  const state = status(book, new Date(saved.lastCheck))!;
  const work: Activity["work"] = [];
  for (const { at: logged, action, payload } of book.missionLog()) {
    const at = payload.at ?? payload.startedAt ?? logged;
    switch (action) {
      case "work plan":
        if (payload.priorities) work.push({ at, action: "day" });
        break;
      case "experiment registered":
        work.push({ at, action: "experiment", count: payload.assigned });
        break;
      case "control retained":
        work.push({ at, action: "retain" });
        break;
      case "baseline selected":
        work.push({ at, action: "baseline" });
        break;
      case "repair verified":
        work.push({ at, action: "repair" });
        break;
      case "missed checks":
        work.push({ at, action: "gap", count: payload.hours });
        break;
      case "mission paused":
        work.push({ at, action: "suspend" });
        break;
      case "mission resumed":
        work.push({ at, action: "resume" });
        break;
      case "controller error":
        work.push({ at, action: "controller" });
        break;
      case "mission check":
        work.push({ at, action: "check", phase: payload.phase });
        break;
    }
    if (work.length >= 50) break;
  }
  const rounds = state.results.map((result, i) => {
    const plan = book.get(result.id);

    const intake = book.intake(plan.id);
    const available =
      state.phase === "observing" && i === state.results.length - 1
        ? book.inspect(plan.id, book.snapshot(plan.id)).filter((r) => r.draft)
            .length
        : 0;
    return {
      started: plan.experiment.startedAt,
      closes: result.closesAt,
      a: compact(result.revisionA),
      b: compact(result.revisionB),
      A: counts(result.arms.A),
      B: counts(result.arms.B),
      selection: state.trials[i].selected ?? "none",
      decision: result.decision,
      intake: { companies: intake.companies, ...intake.counts },
      holds: {
        hold: intake.reasons.hold ?? 0,
        policy: intake.reasons.policy ?? 0,
        conflict: intake.reasons.conflict ?? 0,
        copy: intake.reasons.copy ?? 0,
      },
      available,
    };
  });
  return activitySchema.parse({
    format: "studio.activity/v1",
    mode,
    checked: state.lastCheck,
    phase: state.phase,
    baseline: compact(state.baseline),
    sessions: state.sessions,
    rounds,
    work,
  });
}

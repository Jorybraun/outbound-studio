import { activitySchema, type Activity } from "../../app/agents/activity";
import { Book } from "./book";
import { status } from "./mission";
import { validatedPacket } from "./queue";
import { compile } from "./graph";
import { targets } from "./recovery-store";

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
  return book.readSnapshot(() => snapshot(book, mode));
}
function snapshot(book: Book, mode: Activity["mode"]) {
  const saved = book.standing() as { lastCheck?: string } | null;
  if (!saved?.lastCheck)
    throw Error("Run the mission before exporting a report.");
  const state = status(book, new Date(saved.lastCheck))!;
  const work: Activity["work"] = [];
  const checks = new Set<string>();
  for (const { at: logged, action, payload } of book.missionLog()) {
    const at = payload.at ?? payload.startedAt ?? logged;
    switch (action) {
      case "software watching":
      case "software isolated":
      case "software testing":
      case "software review":
      case "software blocked":
      case "software stopped":
      case "software resolved":
      case "software unavailable":
        work.push({ at, action });
        break;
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
      case "roles reviewed":
        work.push({ at, action, count: payload.approved + payload.declined });
        break;
      case "research completed":
      case "research failed":
      case "research interrupted":
        work.push({ at, action, count: payload.count });
        break;
      case "mission check": {
        const key = JSON.stringify([
          at.slice(0, 10),
          payload.phase,
          payload.campaign,
        ]);
        if (checks.has(key)) break;
        checks.add(key);
        work.push({ at, action: "check", phase: payload.phase });
        break;
      }
    }
    if (work.length >= 50) break;
  }
  const { used, usedToday } = book.research.usage(saved.lastCheck.slice(0, 10));
  const rounds = state.results.map((result, i) => {
    const plan = book.get(result.id);

    const intake = book.intake(plan.id);
    const visible =
      state.phase === "observing" && i === state.results.length - 1
        ? book
            .inspect(
              plan.id,
              book.snapshot(plan.id),
              new Date(saved.lastCheck!),
            )
            .filter((r) => r.draft)
        : [];
    const progress = book.research.progress(plan.id);
    const research = {
      completed: 0,
      interrupted: 0,
      failed: 0,
      running: 0,
      sessions: 0,
      pending: 0,
      ...(state.recovery ? { isolated: 0 } : {}),
      available: 0,
    };
    for (const job of progress.values()) {
      research[job.state]++;
      research.sessions += job.sessions;
    }
    const arms = [compile(plan.baseline), compile(plan.candidate)];
    const specialists = [plan.baseline, plan.candidate].map(
      (g) =>
        new Map(
          g.nodes.filter((n) => n.kind === "agent").map((n) => [n.id, n]),
        ),
    );
    // Many companies share a branch. Inspect each unique path only once.
    const blocked = new Map<string, boolean>();
    for (const row of visible) {
      const job = progress.get(row.companyId);
      if (
        job?.state === "completed" &&
        validatedPacket(book, plan.id, row, arms[row.arm === "A" ? 0 : 1])
      )
        research.available++;
      if (job) continue;
      const byId = specialists[row.arm === "A" ? 0 : 1];
      const path = row.path.flatMap((id) => byId.get(id) ?? []);
      if (!path.length) continue;
      const key = JSON.stringify([row.arm, row.path]);
      if (research.isolated !== undefined) {
        if (!blocked.has(key)) {
          const route = book.recovery.route(
            targets(state.config, plan.id, i + 1, path),
          );
          blocked.set(key, !!route.blocked);
        }
        if (blocked.get(key)) {
          research.isolated++;
          continue;
        }
      }
      research.pending++;
    }
    return {
      started: plan.experiment.startedAt,
      closes: result.closesAt,
      a: compact(result.revisionA),
      b: compact(result.revisionB),
      A: counts(result.arms.A),
      B: counts(result.arms.B),
      ...(result.audiences ? { audiences: result.audiences } : {}),
      selection:
        result.audiences && state.trials[i].selected !== result.decision
          ? "none"
          : (state.trials[i].selected ?? "none"),
      decision: result.decision,
      intake: { companies: intake.companies, ...intake.counts },
      holds: {
        hold: intake.reasons.hold ?? 0,
        policy: intake.reasons.policy ?? 0,
        conflict: intake.reasons.conflict ?? 0,
        copy: intake.reasons.copy ?? 0,
      },
      available: visible.length,
      ...(state.specialistSessions ? { research } : {}),
    };
  });
  return activitySchema.parse({
    format: "studio.activity/v1",
    mode,
    checked: state.lastCheck,
    phase: state.phase,
    baseline: compact(state.baseline),
    sessions: state.sessions,
    ...(state.discovery ? { discovery: state.discovery } : {}),
    ...(state.daily ? { daily: state.daily } : {}),
    ...(state.factory ? { factory: state.factory } : {}),
    ...(state.recovery ? { recovery: state.recovery } : {}),
    ...(state.specialistSessions
      ? { allowance: { ...state.specialistSessions, used, usedToday } }
      : {}),
    rounds,
    work,
  });
}

import { createHash } from "node:crypto";
import {
  catalog,
  runPipeline,
  type Scenario,
} from "../../app/preview/pipeline/tools";

// Limit checks to built-in examples. No user-supplied records, mappings or actions.
export function diagnose(source: string, scenario: Scenario) {
  const item = catalog().find((entry) => entry.id === source);
  if (!item || !["normal", "renamed"].includes(scenario))
    throw Error("Choose a registered fixture and a supported scenario.");

  const original = item.starter;
  const revision = createHash("sha256")
    .update(JSON.stringify(original))
    .digest("hex");
  const before = runPipeline(original, scenario);
  const { finding, rows } = before;
  const base = {
    scope: "fixtures/v1/" + source,
    revision,
    scenario,
    unit: item.unit,
    entered: rows.length,
    before: before.complete,
    finding,
  };
  if (!finding)
    return {
      ...base,
      result: "healthy",
      next: "Check again on the next scheduled run.",
      after: null,
      proposal: null,
      original,
      lesson: null,
    };

  // Only change the source field. Compare against a healthy control as well as
  // the broken baseline so a gain in volume cannot mask a lost stop.
  const candidate = { ...original, binding: finding.observed };
  const after = runPipeline(candidate, scenario);
  const control = runPipeline(original, "normal");
  const safe =
    !after.finding &&
    before.complete === 0 &&
    rows.length === after.rows.length &&
    rows.length === control.rows.length &&
    new Set(rows.map((row) => row.id)).size === rows.length &&
    rows.every((row, i) => {
      const stop = after.stops.get(row.id);
      return (
        row.id === after.rows[i].id &&
        row.id === control.rows[i].id &&
        stop?.rule.id === control.stops.get(row.id)?.rule.id &&
        (stop !== undefined ||
          !row.failed.some((id) =>
            item.checks.some((c) => c.id === id && !c.optional),
          ))
      );
    });

  return {
    ...base,
    original,
    result: safe ? "review" : "blocked",
    after: after.complete,
    proposal: safe ? after.definition : null,
    lesson: safe
      ? `Recheck ${finding.expected} → ${finding.observed} against the same fixture and all required gates.`
      : null,
    next: safe
      ? "Review the field change in Studio before activation. Keep the original for rollback."
      : "Leave the mapping unchanged and inspect the failed comparison.",
  };
}

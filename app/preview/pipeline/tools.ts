import { z } from "zod";
import { sources, type Source, type Row, type Rule } from "./sources";

const name = z.string().trim().min(1).max(48);
export const pipelineSchema = z.strictObject({
  format: z.literal("studio.pipeline/v1"),
  name,
  source: name,
  binding: name,
  stages: z
    .array(z.strictObject({ name, rules: z.array(name).min(1).max(24) }))
    .min(1)
    .max(12),
});
export type Pipeline = z.infer<typeof pipelineSchema>;
export type Scenario = "normal" | "renamed";
export const starter = (s: Source): Pipeline => ({
  format: "studio.pipeline/v1",
  name: s.label,
  source: s.id,
  binding: s.field,
  stages: s.initial,
});
export function catalog() {
  return sources.map((s) => ({
    id: s.id,
    unit: s.unit,
    description: s.overview,
    checks: s.checks,
    columns: Object.keys(s.rows[0].values),
    field: s.field,
    renamed: s.renamed,
    starter: starter(s),
  }));
}
export function validate(input: unknown) {
  const parsed = pipelineSchema.safeParse(input);
  if (!parsed.success)
    throw Error("Check the pipeline format, name, source, binding and stages.");
  const definition = parsed.data;
  const source = sources.find((s) => s.id === definition.source);
  if (!source || ![source.field, source.renamed].includes(definition.binding))
    throw Error("Select a registered source and field.");
  const order = definition.stages.flatMap((stage) => stage.rules);
  const required = source.checks
    .filter((rule) => !rule.optional)
    .map((rule) => rule.id);
  if (
    new Set(order).size !== order.length ||
    order.some((id) => !source.checks.some((r) => r.id === id)) ||
    required.some(
      (id, i) => order.filter((field) => required.includes(field))[i] !== id,
    ) ||
    !required.includes(order[0]) ||
    new Set(definition.stages.map((s) => s.name.toLowerCase())).size !==
      definition.stages.length
  )
    throw Error(
      "Keep every required check once, in order. Use distinct stage names and only registered rules.",
    );
  return { definition, source };
}

export type Stop = { index: number; rule: Rule };
export type Partition = {
  name: string;
  passed: Row[];
  stopped: Map<Rule, Row[]>;
  entered: number;
  lost: number;
};
export function runPipeline(
  input: unknown,
  scenario: Scenario = "normal",
  segment = "",
) {
  const { source, definition } = validate(input);
  const field = scenario === "normal" ? source.field : source.renamed;
  const finding =
    field === definition.binding
      ? null
      : {
          expected: definition.binding,
          observed: field,
          source: source.fieldLabel,
        };
  const unavailable: Rule = {
    id: "unavailable",
    reason: "Source field missing",
    verdict: "Research",
    next: "Check the source mapping. Keep affected records on hold until the check passes.",
  };
  const rows = source.rows.filter((r) => !segment || r.segment === segment);
  const stops = new Map<string, Stop>();
  let remaining = rows;
  const stages = definition.stages.map(({ name, rules }, index) => {
    const entered = remaining.length;
    const checks = rules.map((id) => source.checks.find((r) => r.id === id)!);
    const stopped = new Map<Rule, Row[]>();
    const passed = remaining.filter((row) => {
      // First failed check owns the record. A source outage never implies a negative fact.
      for (const rule of checks) {
        const fail =
          finding && rule.id === source.bindingCheck
            ? unavailable
            : row.failed.includes(rule.id)
              ? rule
              : null;
        if (!fail) continue;
        if (!stopped.has(fail)) stopped.set(fail, []);
        stopped.get(fail)!.push(row);
        stops.set(row.id, { index, rule: fail });
        return false;
      }
      return true;
    });
    remaining = passed;
    return { name, passed, stopped, entered, lost: entered - passed.length };
  });
  return {
    rows,
    source,
    stages,
    definition,
    finding,
    stops,
    complete: remaining.length,
  };
}
export type Report = ReturnType<typeof runPipeline>;
export function simulatePipeline(
  input: unknown,
  scenario: Scenario = "normal",
) {
  const r = runPipeline(input, scenario);
  return {
    definition: r.definition,
    finding: r.finding,
    unit: r.source.unit,
    entered: r.rows.length,
    complete: r.complete,
    stages: r.stages.map(({ name, entered, passed, stopped }) => ({
      name,
      entered,
      passed: passed.length,
      stopped: Array.from(stopped, ([rule, rows]) => ({
        check: rule.id,
        count: rows.length,
      })),
    })),
  };
}
export function activation(
  current: Pipeline,
  candidate: unknown,
  scenario: Scenario,
) {
  const next = runPipeline(candidate, scenario);
  if (next.source.id !== current.source || next.finding)
    throw Error("Resolve the source mapping before activating this pipeline.");
  return { current: next.definition, previous: current };
}
export function exportSheet(report: Report, rows: Row[]) {
  const cell = (v: string) =>
    '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  const columns = Object.keys(report.source.rows[0].values);
  return [
    [
      "ID",
      report.source.singular,
      "Segment",
      ...columns,
      "Last stage",
      "Status",
      "Reason",
      "Next step",
    ],
    ...rows.map((r) => {
      const stop = report.stops.get(r.id);
      return [
        r.id,
        r.name,
        r.segment,
        ...columns.map((k) => r.values[k]),
        report.stages[stop?.index ?? report.stages.length - 1].name,
        stop?.rule.verdict ?? "Passed",
        stop?.rule.reason ?? "",
        stop?.rule.next ?? "",
      ];
    }),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}

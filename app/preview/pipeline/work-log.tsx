import { useState, useRef, useEffect } from "react";
import { X } from "lucide-react";
import { z } from "zod";
import { type Pipeline, type Scenario, runPipeline } from "./tools";

const entry = z.strictObject({
  id: z.string(),
  at: z.string(),
  revision: z.number(),
  cause: z.string(),
  summary: z.string(),
  next: z.string(),
  lesson: z.string(),
});
type Entry = z.infer<typeof entry>;
const key = (id: string) => "studio.checks.v1." + id;
function list(source: string): Entry[] {
  return z
    .array(entry)
    .max(120)
    .parse(JSON.parse(localStorage.getItem(key(source)) ?? "[]"));
}
export function recordCheck(
  plan: Pipeline,
  scenario: Scenario,
  cause: string,
  revision: number,
) {
  const rows = list(plan.source);
  const result = runPipeline(plan, scenario);
  const { finding } = result;
  const next = finding
    ? runPipeline({ ...plan, binding: finding.observed }, scenario)
    : undefined;
  const lesson = finding
    ? "Check " +
      finding.expected +
      " → " +
      finding.observed +
      " against the original cohort before accepting this field change."
    : "";
  const item: Entry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    revision,
    cause,
    summary: finding
      ? "Missing " +
        finding.expected +
        ". Updating the field to " +
        finding.observed +
        " would restore " +
        next!.complete +
        " of " +
        result.rows.length +
        " records through all stages."
      : result.rows.length +
        " records checked. " +
        result.complete +
        " passed all stages.",
    next: finding
      ? "Review the proposed source mapping."
      : "Recheck in 15 minutes while this view stays open.",
    lesson,
  };
  localStorage.setItem(
    key(plan.source),
    JSON.stringify([item, ...rows].slice(0, 120)),
  );
}
export function WorkLog({
  source,
  close,
}: {
  source: string;
  close: () => void;
}) {
  const [items, set] = useState<Entry[]>([]);
  const [error, warn] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    try {
      set(list(source));
    } catch {
      warn(true);
    }
  }, [source]);
  const lessons = [...new Set(items.map((i) => i.lesson).filter(Boolean))];
  return (
    <dialog ref={ref} className="pf-dialog pf-revision" onCancel={close}>
      <div className="pf-break">
        <small>Preview · {source}</small>
        <button className="quiet" aria-label="Close work log" onClick={close}>
          <X />
        </button>
      </div>
      <h2>Work log</h2>
      <p>
        Browser checks only. The last 120 checks stay on this device. The
        optional Eve worker keeps its own journal.
      </p>
      {error && <p role="alert">Could not read the browser log.</p>}
      <h4>Up next</h4>
      <p>{items[0]?.next ?? "Check the source when you open the pipeline."}</p>
      {!!lessons.length && (
        <details open className="pf-sources">
          <summary>Source notes · {lessons.length}</summary>
          {lessons.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </details>
      )}
      {items.map((item) => (
        <article key={item.id} className="pf-sources">
          <small>
            {new Date(item.at).toLocaleString()} · v{item.revision} ·{" "}
            {item.id.slice(0, 8)}
          </small>
          <h4>{item.cause}</h4>
          <p>{item.summary}</p>
        </article>
      ))}
    </dialog>
  );
}

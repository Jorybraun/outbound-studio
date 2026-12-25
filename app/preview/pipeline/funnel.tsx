import { ArrowRight, ChevronRight, Table2 } from "lucide-react";
import { useRef, useState } from "react";
import type { Report } from "./tools";

export const fmt = (n: number) => n.toLocaleString("en-US");
export const rate = (n: number, d: number) =>
  d ? ((100 * n) / d).toFixed(1) + "%" : "—";
export type Slice = {
  stage: number;
  kind: "through" | "out" | "all";
  reason?: string;
  status?: string;
};

export function Funnel({
  report,
  open,
}: {
  report: Report;
  open: (s: Slice) => void;
}) {
  const { stages, source, rows, complete } = report;
  const largest = stages.reduce(
    (best, s, i) => (s.lost > stages[best].lost ? i : best),
    0,
  );
  const [index, pick] = useState(largest);
  const stage = stages[index] ?? stages[largest];
  const inspector = useRef<HTMLElement>(null);
  const reasons = Array.from(stage.stopped.entries()).sort(
    (a, b) => b[1].length - a[1].length,
  );
  const display = [
    { name: source.audience, entered: rows.length, passed: rows, lost: 0 },
    ...stages,
  ];
  return (
    <div className="pf-grid">
      <section className="pf-chart">
        <div className="pf-intro">
          <div>
            <h1>
              {fmt(rows.length)} {source.unit}
            </h1>
            <p>
              One entry per {source.singular.toLowerCase()} · {fmt(complete)}{" "}
              through all stages
            </p>
          </div>
          <div>
            <b>{rate(complete, rows.length)}</b>
            <p>Overall conversion</p>
          </div>
        </div>
        <div className="pf-labels pf-band">
          <span>Stage</span>
          <span>Remaining</span>
          <span>Count</span>
          <span>Pass rate</span>
          <span>Drop-off</span>
        </div>
        {display.map(({ name, entered, passed, lost }, i) => {
          const width = (100 * passed.length) / rows.length,
            previous = (100 * entered) / rows.length;
          const points = [
            [50 - previous / 2, 0],
            [50 + previous / 2, 0],
            [50 + width / 2, 30],
            [50 + width / 2, 60],
            [50 - width / 2, 60],
            [50 - width / 2, 30],
          ];
          return (
            <button
              key={i}
              className="pf-band pf-strip"
              data-stage={i}
              aria-pressed={i === index + 1}
              onClick={() => {
                if (!i) return open({ stage: -1, kind: "all" });
                pick(i - 1);
                if (matchMedia("(max-width: 960px)").matches)
                  inspector.current?.scrollIntoView({ block: "start" });
              }}
            >
              <span>
                <small>{String(i).padStart(2, "0")}</small>
                {name}
              </span>
              <svg
                viewBox="0 0 100 60"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <polygon
                  points={points.map((p) => p.join(",")).join(" ")}
                  style={{ opacity: i === index + 1 ? 1 : 0.83 - i * 0.027 }}
                />
              </svg>
              <b>{fmt(passed.length)}</b>
              <span>{i ? rate(passed.length, entered) : "—"}</span>
              <span>{lost ? "−" + fmt(lost) : "—"}</span>
            </button>
          );
        })}
        <p className="pf-note">
          Width shows share of the original group. Pass rate uses the previous
          stage. Click a row to inspect it.
        </p>
      </section>
      <section className="pf-side" ref={inspector}>
        <small>
          {index === largest && stage.lost
            ? "Largest drop-off"
            : "Stage detail"}{" "}
          · {String(index + 1).padStart(2, "0")}
        </small>
        <h2>{stage.name}</h2>
        <p>
          {fmt(stage.entered)} entered · {fmt(stage.passed.length)} passed
        </p>
        <div className="pf-break">
          <h3>
            {stage.lost
              ? fmt(stage.lost) + " stopped here"
              : stage.entered
                ? "All passed"
                : "No records reached this stage"}
          </h3>
          {!!stage.lost && <span>{rate(stage.lost, stage.entered)}</span>}
        </div>
        {reasons.map(([reason, stopped]) => (
          <button
            key={reason.id}
            className="pf-reason"
            onClick={() =>
              open({ kind: "out", stage: index, reason: reason.id })
            }
          >
            <span>
              {reason.reason}
              <small>{reason.verdict}</small>
            </span>
            <b>{fmt(stopped.length)}</b>
            <ChevronRight />
          </button>
        ))}
        {reasons.length > 0 && (
          <>
            <h4>Next check for the largest group</h4>
            <p>{reasons[0][0].next}</p>
          </>
        )}
        <div className="pf-buttons">
          <button
            disabled={!stage.lost}
            className="primary"
            onClick={() => open({ kind: "out", stage: index })}
          >
            <Table2 />
            Inspect drop-off
          </button>
          <button
            disabled={!stage.passed.length}
            onClick={() => open({ kind: "through", stage: index })}
          >
            Passed <ArrowRight />
          </button>
        </div>
        <details className="pf-sources">
          <summary>Source & counting rules</summary>
          <p>{source.overview}</p>
          {Array.from(new Set(rows.map((r) => r.values.Source))).map(
            (origin) => (
              <div className="pf-break" key={origin}>
                {origin}
                <b>
                  {fmt(rows.filter((r) => r.values.Source === origin).length)}
                </b>
              </div>
            ),
          )}
          <p>
            Each record stops at its first unmet check. Passing a stage includes
            records that stop later.
          </p>
        </details>
      </section>
    </div>
  );
}

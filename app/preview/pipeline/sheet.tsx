import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Search,
  X,
} from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { exportSheet, type Report } from "./tools";
import type { Row } from "./sources";
import { fmt, type Slice } from "./funnel";

export function saveFile(data: string, name: string, mime: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RowDetail({
  row,
  report,
  close,
}: {
  row: Row;
  report: Report;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const stop = report.stops.get(row.id);
  return (
    <dialog className="pf-dialog" ref={ref} onCancel={close}>
      <div className="pf-break">
        <small>{row.id} · Fictional record</small>
        <button className="quiet" aria-label="Close record" onClick={close}>
          <X />
        </button>
      </div>
      <h2>{row.name}</h2>
      <p>{row.segment}</p>
      <dl>
        {Object.entries(row.values).map(([field, value]) => (
          <div key={field}>
            <dt>{field}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h4>Record path</h4>
      {report.stages
        .slice(0, stop ? stop.index + 1 : undefined)
        .map((stage, i) => (
          <div className="pf-path" key={stage.name}>
            {i === stop?.index ? <span>•</span> : <Check size={14} />}
            {stage.name}
            <small className="push">
              {i === stop?.index ? stop.rule.verdict : "Passed"}
            </small>
          </div>
        ))}
      {stop && (
        <>
          <h4>{stop.rule.reason}</h4>
          <p>{stop.rule.next}</p>
        </>
      )}
    </dialog>
  );
}

export function Sheet({
  report,
  slice,
  change,
  back,
  backLabel,
}: {
  report: Report;
  slice: Slice;
  change: (s: Slice) => void;
  back: () => void;
  backLabel: string;
}) {
  const [query, search] = useState(""),
    [page, jump] = useState(0),
    [row, pick] = useState<Row>();
  const [sort, order] = useState({ field: "ID", ascending: true });
  const stage = report.stages[slice.stage];
  const stopReasons = Array.from(stage?.stopped ?? []);
  const reason = stopReasons.find(([r]) => r.id === slice.reason);
  const subset = slice.status
    ? report.rows.filter(
        (row) =>
          (report.stops.get(row.id)?.rule.verdict ?? "Passed") === slice.status,
      )
    : !stage || slice.kind === "all"
      ? report.rows
      : slice.kind === "through"
        ? stage.passed
        : reason
          ? reason[1]
          : stopReasons.flatMap(([, r]) => r);
  function values(r: Row): Record<string, string> {
    const s = report.stops.get(r.id);
    return {
      ID: r.id,
      [report.source.singular]: r.name,
      Segment: r.segment,
      Status: s?.rule.verdict ?? "Passed",
      Reason: s?.rule.reason ?? "All checks passed",
      ...r.values,
    };
  }
  const columns = Object.keys(values(report.rows[0]));
  const collator = new Intl.Collator("en", { numeric: true });
  const rows = subset
    .map((r) => ({ r, v: values(r) }))
    .filter(({ v }) =>
      Object.values(v)
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        collator.compare(a.v[sort.field], b.v[sort.field]) *
        (sort.ascending ? 1 : -1),
    );
  const pages = Math.max(1, Math.ceil(rows.length / 25)),
    at = Math.min(page, pages - 1);
  return (
    <section className="pf-sheet">
      <div className="pf-break">
        <button className="quiet" onClick={back}>
          <ArrowLeft />
          {backLabel}
        </button>
        <h2>
          {slice.status ??
            reason?.[0].reason ??
            (stage
              ? stage.name +
                " · " +
                (slice.kind === "out" ? "Drop-off" : "Passed")
              : "All records")}
        </h2>
        <span>
          {fmt(rows.length)} of {fmt(report.rows.length)}
        </span>
        {(stage || slice.status) && (
          <button
            onClick={() => {
              change({ stage: -1, kind: "all" });
              jump(0);
              search("");
            }}
          >
            Clear filter
          </button>
        )}
        <div className="pf-search">
          <Search size={15} />
          <input
            aria-label="Search sheet"
            placeholder="Search sheet"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              jump(0);
            }}
          />
        </div>
        <button
          disabled={!rows.length}
          onClick={() =>
            saveFile(
              exportSheet(
                report,
                rows.map((r) => r.r),
              ),
              report.source.id + "-selection.csv",
              "text/csv;charset=utf-8",
            )
          }
        >
          <Download />
          Export CSV
        </button>
      </div>
      <div className="pf-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((key) => (
                <th
                  key={key}
                  aria-sort={
                    sort.field === key
                      ? sort.ascending
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    className="quiet"
                    onClick={() => {
                      order({
                        field: key,
                        ascending: sort.field !== key || !sort.ascending,
                      });
                      jump(0);
                    }}
                  >
                    {key}{" "}
                    {sort.field === key ? (sort.ascending ? "↑" : "↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(at * 25, at * 25 + 25).map(({ r, v }) => (
              <tr key={r.id} onClick={() => pick(r)}>
                {columns.map((key) => (
                  <td key={key}>
                    {key === report.source.singular ? (
                      <button className="quiet" onClick={() => pick(r)}>
                        {v[key]}
                      </button>
                    ) : (
                      v[key]
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p>No matching records. Clear the search or try another segment.</p>
        )}
      </div>
      <div className="pf-pages">
        <span>
          Final status across the whole pipeline · Click a row for its path
        </span>
        <button
          aria-label="Previous page"
          disabled={!at}
          onClick={() => jump(at - 1)}
        >
          <ArrowLeft />
        </button>
        {at + 1} / {pages}
        <button
          aria-label="Next page"
          disabled={at + 1 === pages}
          onClick={() => jump(at + 1)}
        >
          <ArrowRight />
        </button>
      </div>
      {row && (
        <RowDetail row={row} report={report} close={() => pick(undefined)} />
      )}
    </section>
  );
}

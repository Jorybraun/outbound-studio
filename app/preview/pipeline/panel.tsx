"use client";
import { useState, useRef, useEffect, useMemo } from "react";
import {
  Activity,
  Braces,
  Check,
  Download,
  Funnel as Icon,
  GitCompare,
  Table2,
  Undo2,
  X,
} from "lucide-react";
import {
  type Pipeline,
  type Scenario,
  starter,
  validate,
  activation,
  runPipeline,
  type Report,
} from "./tools";
import { sources, type Source } from "./sources";
import { Funnel, fmt, type Slice } from "./funnel";
import { Handoffs } from "./handoffs";
import { Network } from "lucide-react";
import { Sheet, saveFile } from "./sheet";
import { WorkLog, recordCheck } from "./work-log";
import "./pipeline.css";

type Release = {
  revision?: number;
  current: Pipeline;
  previous?: Pipeline;
  scenario: Scenario;
};
const storage = (source: Source) => "studio.pipeline.v1." + source.id;
const initial = (source: Source): Release => ({
  current: starter(source),
  scenario: "normal",
});
function readRelease(source: Source): Release {
  const raw = localStorage.getItem(storage(source));
  if (!raw) return initial(source);
  const { current, previous, scenario, revision = 1 } = JSON.parse(raw);
  if (!Number.isSafeInteger(revision) || revision < 1)
    throw Error("Bad revision");
  for (const item of [current, previous].filter(Boolean)) {
    if (validate(item).source.id !== source.id) throw Error("Wrong source");
  }
  if (!current || !["normal", "renamed"].includes(scenario))
    throw Error("Invalid release");
  return {
    current: validate(current).definition,
    previous: previous ? validate(previous).definition : undefined,
    scenario,
    revision,
  };
}
type Mode = "file" | "repair" | "monitor" | "rollback";
function Revision({
  mode,
  release,
  close,
  save,
}: {
  mode: Mode;
  release: Release;
  close: () => void;
  save: (next: Release) => void;
}) {
  const { current, scenario, previous } = release;
  const report = runPipeline(current, scenario);
  const ref = useRef<HTMLDialogElement>(null);
  const [problem, warn] = useState("");
  const proposal =
    mode === "rollback"
      ? previous!
      : mode === "repair" && report.finding
        ? { ...current, binding: report.finding.observed }
        : current;
  const [json, set] = useState(() => JSON.stringify(proposal, null, 2));
  const [comparison, compare] = useState<Report | undefined>(
    mode === "repair" || mode === "rollback"
      ? runPipeline(proposal, scenario)
      : undefined,
  );
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function inspect() {
    try {
      if (json.length > 32000) throw Error("Choose a definition under 32 KB.");
      const r = runPipeline(JSON.parse(json), scenario);
      if (r.source.id !== report.source.id)
        throw Error("Select the matching data source first.");
      compare(r);
      warn("");
    } catch (e) {
      warn(
        e instanceof SyntaxError
          ? "Enter a valid JSON definition."
          : e instanceof Error
            ? e.message
            : "Cannot read file.",
      );
      compare(undefined);
    }
  }
  function activate(next: Pipeline) {
    try {
      if (
        localStorage.getItem(storage(report.source)) !== null &&
        JSON.stringify(readRelease(report.source)) !== JSON.stringify(release)
      )
        throw Error(
          "Another tab changed this pipeline. Reload before continuing.",
        );
      const candidate =
        mode === "rollback"
          ? { current: next, previous: current }
          : activation(current, next, scenario);
      save({ ...candidate, scenario });
    } catch (e) {
      warn(e instanceof Error ? e.message : "Could not save this revision.");
    }
  }
  const changed =
    !!comparison &&
    JSON.stringify(comparison.definition) !== JSON.stringify(current);
  return (
    <dialog className="pf-dialog pf-revision" ref={ref} onCancel={close}>
      <div className="pf-break">
        <small>{report.source.label} · Fictional data</small>
        <button className="quiet" aria-label="Close revision" onClick={close}>
          <X />
        </button>
      </div>
      <h2>
        {
          {
            file: "Pipeline file",
            repair: "Review source repair",
            monitor: "Source monitor",
            rollback: "Restore previous revision",
          }[mode]
        }
      </h2>
      {mode === "monitor" && (
        <>
          <p>
            The preview checks the mapped field whenever the pipeline or source
            changes. Simulate a renamed column to see which records stop.
          </p>
          <div className="pf-path">
            {report.source.fieldLabel}
            <b className="push">
              {report.finding ? "Field missing" : "Mapped"}
            </b>
          </div>
          <div className="pf-path">
            Expected<code className="push">{current.binding}</code>
          </div>
          <div className="pf-path">
            Available
            <code className="push">
              {scenario === "normal"
                ? report.source.field
                : report.source.renamed}
            </code>
          </div>
          <p>
            No live connection. Changing the example affects this browser only.
          </p>
          <button
            onClick={() =>
              save({
                ...release,
                scenario: scenario === "normal" ? "renamed" : "normal",
              })
            }
          >
            {scenario === "normal"
              ? "Simulate field change"
              : "Restore source field"}
          </button>
        </>
      )}
      {mode === "file" && (
        <>
          <p>
            Edit the stages or import a proposal from Eve. Preview it against
            the whole dataset before making it active here. Rules can only use
            registered checks.
          </p>
          <textarea
            aria-label="Pipeline JSON"
            spellCheck={false}
            value={json}
            onChange={(e) => {
              set(e.target.value);
              compare(undefined);
              warn("");
            }}
          />
          <div className="pf-buttons">
            <label className="button pf-upload">
              Import
              <input
                aria-label="Import pipeline"
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const f = e.currentTarget.files?.[0];
                  if (!f) return;
                  e.currentTarget.value = "";
                  try {
                    if (f.size > 32000) throw Error();
                    set(await f.text());
                    compare(undefined);
                    warn("");
                  } catch {
                    warn("Choose a readable JSON file under 32 KB.");
                    compare(undefined);
                  }
                }}
              />
            </label>
            <button
              onClick={() =>
                saveFile(
                  JSON.stringify(current, null, 2),
                  current.source + ".pipeline.json",
                  "application/json",
                )
              }
            >
              <Download />
              Active file
            </button>
            <button className="primary" onClick={inspect}>
              <GitCompare />
              Preview changes
            </button>
          </div>
          <details className="pf-sources">
            <summary>Available checks</summary>
            {report.source.checks.map((r) => (
              <p key={r.id}>
                <code>{r.id}</code> · {r.reason}{" "}
                {r.optional ? "(optional)" : ""}
              </p>
            ))}
          </details>
        </>
      )}
      {comparison && (
        <div className="pf-compare">
          <h3>{comparison.definition.name}</h3>
          <p>
            Same {fmt(report.rows.length)} {report.source.unit} · No sending or
            live deployment
          </p>
          {(mode === "repair" || mode === "rollback") && (
            <pre>
              − {current.binding}
              {"\n"}+ {comparison.definition.binding}
            </pre>
          )}
          <div className="pf-path">
            Through all stages{" "}
            <b className="push">
              {fmt(report.complete)} → {fmt(comparison.complete)}
            </b>
          </div>
          <div className="pf-path">
            Source checks{" "}
            <b className="push">
              {comparison.finding
                ? "Missing field · stops progression"
                : "Passed"}
            </b>
          </div>
          <details className="pf-sources">
            <summary>Proposed stages</summary>
            {comparison.stages.map((s) => (
              <div className="pf-path" key={s.name}>
                {s.name}
                <b className="push">{fmt(s.passed.length)}</b>
              </div>
            ))}
          </details>
          <p>
            {mode === "rollback"
              ? "Restore the earlier definition. The simulated source stays as it is."
              : "Activation only changes this browser’s example. The previous definition stays available."}
          </p>
          <button
            className="primary"
            disabled={!changed || (mode !== "rollback" && !!comparison.finding)}
            onClick={() => activate(comparison.definition)}
          >
            {mode === "rollback" ? "Confirm rollback" : "Activate locally"}
          </button>
          {!changed && <p>This is already the active definition.</p>}
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
    </dialog>
  );
}

const everything: Slice = { kind: "all", stage: -1 };
function PipelineView({
  source,
  choose,
}: {
  source: Source;
  choose: (s: Source) => void;
}) {
  const [release, update] = useState(() => {
    try {
      return readRelease(source);
    } catch {
      return undefined;
    }
  });
  const [segment, filter] = useState("");
  const [slice, select] = useState<Slice>();
  const [map, showMap] = useState(() => window.location.hash === "#handoffs");
  useEffect(() => {
    const navigate = () => {
      showMap(window.location.hash === "#handoffs");
      select(undefined);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const [mode, edit] = useState<Mode>();
  const [error, warn] = useState("");
  const [message, reportChange] = useState("");
  const report = useMemo(
    () =>
      runPipeline(
        release?.current ?? starter(source),
        release?.scenario ?? "normal",
        segment,
      ),
    [segment, release, source],
  );
  const [log, showLog] = useState(false);
  const cause = useRef("Opened pipeline");
  useEffect(() => {
    if (!release) return;
    const check = (label: string) => {
      try {
        if (JSON.stringify(readRelease(source)) !== JSON.stringify(release)) {
          warn("A newer version is available. Reload to see it.");
          return;
        }
        recordCheck(
          release.current,
          release.scenario,
          label,
          release.revision ?? 1,
        );
      } catch {
        warn("The work log could not be saved. Check this browser’s storage.");
      }
    };
    check(cause.current);
    const timer = window.setInterval(
      () => check("Scheduled browser check"),
      15 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, [release, source]);
  function save(action: Release) {
    try {
      if (
        release &&
        JSON.stringify(readRelease(source)) !== JSON.stringify(release)
      )
        throw Error();
      cause.current =
        mode === "monitor"
          ? "Source field changed"
          : mode === "rollback"
            ? "Restored previous definition"
            : mode === "repair"
              ? "Source mapping repaired"
              : mode === "file"
                ? "Activated pipeline definition"
                : "Reset pipeline";
      const next = {
        current: action.current,
        previous: action.previous,
        scenario: action.scenario,
        revision:
          (release?.revision ?? 1) + (mode === "monitor" || !release ? 0 : 1),
      };
      localStorage.setItem(storage(source), JSON.stringify(next));
      update(next);
      select(undefined);
      warn("");
      reportChange(
        mode === "rollback"
          ? "Previous revision restored."
          : mode === "monitor"
            ? "Source example changed."
            : mode
              ? "Revision active in this browser."
              : "Example restored.",
      );
      edit(undefined);
    } catch {
      edit(undefined);
      warn(
        "Could not save. Reload to see the latest version and check browser storage.",
      );
    }
  }
  if (!release)
    return (
      <section className="pf-bar" role="alert">
        This pipeline could not be read. {error}
        <button onClick={() => save(initial(source))}>
          Reset this pipeline
        </button>
      </section>
    );
  return (
    <section className="pf" aria-label="Pipeline preview">
      <header className="pf-bar">
        <div className="pf-tabs">
          <button
            className="quiet"
            aria-pressed={!slice && !map}
            onClick={() => {
              window.location.hash = "pipeline";
              showMap(false);
              select(undefined);
            }}
          >
            <Icon />
            Funnel
          </button>
          <button
            className="quiet"
            aria-pressed={!slice && map}
            onClick={() => {
              window.location.hash = "handoffs";
              showMap(true);
              select(undefined);
            }}
          >
            <Network />
            Handoffs
          </button>
          <button
            className="quiet"
            aria-pressed={!!slice}
            onClick={() => select(everything)}
          >
            <Table2 />
            Data sheet
          </button>
        </div>
        <select
          aria-label="Pipeline"
          value={source.id}
          onChange={(e) =>
            choose(sources.find((s) => s.id === e.target.value)!)
          }
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {source.id === s.id ? release.current.name : s.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Segment"
          value={segment}
          onChange={(e) => {
            filter(e.target.value);
            select(slice ? everything : undefined);
          }}
        >
          <option value="">All segments</option>
          {source.segments.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="pf-monitor" onClick={() => edit("monitor")}>
          <Activity />
          {report.finding ? "Source issue" : "Monitor"}
        </button>
        <button onClick={() => showLog(true)}>Work log</button>
        <button onClick={() => edit("file")}>
          <Braces />
          Pipeline file
        </button>
        {release.previous && (
          <button
            aria-label="Roll back"
            title="Roll back"
            onClick={() => edit("rollback")}
          >
            <Undo2 />
          </button>
        )}
      </header>
      {error && (
        <div role="alert" className="pf-warning">
          {error}
        </div>
      )}
      {report.finding ? (
        <div className="pf-warning" role="status">
          <Activity size={16} />
          {report.finding.source} changed. Records are waiting for a valid
          field.<button onClick={() => edit("repair")}>Review repair</button>
        </div>
      ) : (
        message && (
          <div className="pf-warning" role="status">
            <Check size={15} />
            {message}
            <button
              className="quiet"
              aria-label="Dismiss"
              onClick={() => reportChange("")}
            >
              <X />
            </button>
          </div>
        )
      )}
      {slice ? (
        <Sheet
          key={segment}
          report={report}
          slice={slice}
          change={select}
          backLabel={map ? "Handoffs" : "Funnel"}
          back={() => select(undefined)}
        />
      ) : map ? (
        <Handoffs
          key={segment + JSON.stringify(release)}
          report={report}
          open={select}
        />
      ) : (
        <Funnel
          key={segment + JSON.stringify(release)}
          report={report}
          open={select}
        />
      )}
      <footer>
        <span>
          Simulated · {fmt(report.rows.length)} fictional {source.unit}
        </span>
        <span>
          {source.id === "hiring"
            ? "Review simulation · No messages sent"
            : "No live actions"}
        </span>
      </footer>
      {log && <WorkLog source={source.id} close={() => showLog(false)} />}
      {mode && (
        <Revision
          release={release}
          mode={mode}
          close={() => edit(undefined)}
          save={save}
        />
      )}
    </section>
  );
}
export function PipelinePanel() {
  const [source, choose] = useState(sources[0]);
  return <PipelineView key={source.id} source={source} choose={choose} />;
}

import { useEffect, useRef, useState } from "react";
import { History, X, Upload, RotateCcw, ChevronDown } from "lucide-react";
import { activitySchema, actions, type Activity } from "./activity";
import example from "./example-activity.json";

const demo = activitySchema.parse(example);
const date = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const num = (n: number) => n.toLocaleString("en-US");
function message(event: Activity["work"][number], sample: boolean) {
  switch (event.action) {
    case "check":
      return event.phase === "lesson revoked"
        ? "Reverted to the previous baseline"
        : event.phase === "observing"
          ? "Waiting for outcomes"
          : "Checked the mission · " + event.phase;
    case "retain":
      return "Kept the control after an inconclusive result";
    case "baseline":
      return "Selected the next baseline";
    case "experiment":
      return "Assigned " + num(event.count ?? 0) + " companies";
    case "repair":
      return "Verified a source repair";
    case "gap":
      return sample
        ? "Advanced the example clock"
        : num(event.count ?? 0) + " hourly checks missed";
    case "day":
      return "Planned the day’s checks";
    case "controller":
      return "Controller needs attention";
    case "suspend":
      return "Paused by operator";
    case "resume":
      return "Resumed by operator";
    case "retry":
      return "Scheduled a retry";
  }
}
function Experiment({
  trial,
  paused,
}: {
  trial: Activity["rounds"][number];
  paused: boolean;
}) {
  const { A, B, intake } = trial;
  const rate = (group: typeof A) =>
    group.assigned && group.contacted
      ? ((100 * group.qualified) / group.assigned).toFixed(1) + "%"
      : "—";
  return (
    <section className="wa-experiment">
      <div className="line">
        <strong>{num(intake.companies)} companies</strong>
        <small className="push">{num(intake.review)} eligible</small>
      </div>
      <div className="wa-bar" aria-hidden>
        {[intake.review, intake.research, intake.excluded, intake.held].map(
          (n, i) => (
            <span key={i} style={{ flex: n }} />
          ),
        )}
      </div>
      <div className="wa-counts">
        {["Eligible", "Research", "Excluded", "Held"].map((label, i) => (
          <span key={label}>
            <i />
            {label}{" "}
            <b>
              {num(
                [intake.review, intake.research, intake.excluded, intake.held][
                  i
                ],
              )}
            </b>
          </span>
        ))}
      </div>
      {intake.held > 0 && (
        <details className="wa-stops">
          <summary>
            Why {num(intake.held)} were held <ChevronDown />
          </summary>
          <p>
            Opt-out or active hold · {num(trial.holds.hold)}
            <br />
            Supplier policy unresolved · {num(trial.holds.policy)}
            <br />
            Conflicting evidence · {num(trial.holds.conflict)}
            <br />
            Copy needs revision · {num(trial.holds.copy)}
          </p>
        </details>
      )}
      <table>
        <thead>
          <tr>
            <th>Outcome</th>
            <th>A · Control</th>
            <th>B · Proposal</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["Assigned", A.assigned, B.assigned],
              ["Contacted", A.contacted, B.contacted],
              ["Qualified", A.qualified, B.qualified],
              ["Qualified / assigned", rate(A), rate(B)],
              ["Opt-outs", A.optOuts, B.optOuts],
              ["Wrong team", A.wrongTeam, B.wrongTeam],
              ["Hard bounces", A.hardBounces, B.hardBounces],
              ["Conflicting arms", A.contaminated, B.contaminated],
            ] as const
          ).map(([label, a, b]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>{a}</td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="wa-conclusion">
        {trial.selection !== "none" && trial.selection !== trial.decision ? (
          <>
            <RotateCcw /> Previously chose {trial.selection}. Current result is{" "}
            {trial.decision}.
          </>
        ) : paused ? (
          "On hold while the earlier result is reviewed."
        ) : trial.decision === "pending" ? (
          "Window closes " + date(trial.closes) + " UTC."
        ) : trial.decision === "inconclusive" ? (
          "No clear winner."
        ) : (
          "Better measured outcome in " + trial.decision + "."
        )}
      </div>
      <details>
        <summary>
          Revision details <ChevronDown />
        </summary>
        <p>
          Control <code>{trial.a}</code> · Proposal <code>{trial.b}</code>
        </p>
        <p>
          {date(trial.started)} – {date(trial.closes)} UTC · {trial.available}{" "}
          drafts available
        </p>
      </details>
    </section>
  );
}
export function ActivityView({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [report, set] = useState(demo),
    [selected, pick] = useState(0),
    [error, warn] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const sample = report.mode === "example",
    revoked = report.phase === "lesson revoked";
  const trial = report.rounds[selected];
  function replace(next: Activity) {
    set(next);
    const changed = next.rounds.findIndex(
      (t) => t.selection !== "none" && t.selection !== t.decision,
    );
    pick(changed >= 0 ? changed : Math.max(0, next.rounds.length - 1));
    warn("");
  }
  async function read(file?: File) {
    if (!file) return;
    try {
      if (file.size > 250000) throw Error();
      const parsed = activitySchema.parse(JSON.parse(await file.text()));
      replace({ ...parsed, mode: "local" });
    } catch {
      warn("Choose a Studio activity report. The current view is unchanged.");
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label="Operator work log"
      className="wa"
      onCancel={close}
    >
      <header className="line">
        <History size={17} />
        <strong>Work log</strong>
        <span className="wa-badge">
          {sample ? "Offline example" : "Local snapshot"}
        </span>
        <button
          className="quiet push"
          aria-label="Close work log"
          onClick={close}
        >
          <X />
        </button>
      </header>
      <div className="wa-scroller">
        <article>
          <small>Last check · {date(report.checked)} UTC</small>
          <h2>
            {sample && revoked
              ? "A late opt-out put the next round on hold"
              : revoked
                ? "An earlier result changed"
                : report.phase}
          </h2>
          <p>
            {sample && revoked
              ? "B produced more qualified replies. A later opt-out raised its opt-out rate above A’s, so Eve restored the original baseline and withheld the " +
                num(report.rounds[1].intake.review) +
                " drafts in round 2."
              : actions[report.phase]}
          </p>
        </article>
        <div className="wa-columns">
          <section>
            <div className="wa-picks line">
              {report.rounds.map((t, i) => (
                <button
                  className="quiet"
                  key={i}
                  aria-pressed={selected === i}
                  onClick={() => pick(i)}
                >
                  Round {i + 1}
                </button>
              ))}
            </div>
            {trial ? (
              <Experiment trial={trial} paused={revoked && selected > 0} />
            ) : (
              <p>No experiment has been registered yet.</p>
            )}
          </section>
          <section className="wa-history">
            <h4>Recent decisions</h4>
            <ol>
              {report.work.map((ev, i) => (
                <li key={i}>
                  <small>{date(ev.at)} UTC</small>
                  {message(ev, sample)}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
      <footer>
        <div className="line">
          <label className="button">
            <Upload />
            Open report
            <input
              aria-label="Open activity report"
              type="file"
              accept=".json"
              onChange={(event) => {
                void read(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          {!sample && (
            <button className="quiet" onClick={() => replace(demo)}>
              Show example
            </button>
          )}
          <small className="push">
            {sample ? "Fictional outcomes · " : ""}
            {report.sessions} planning sessions
          </small>
        </div>
        {error && <p role="alert">{error}</p>}
      </footer>
    </dialog>
  );
}

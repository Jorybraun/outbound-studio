import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  History,
  X,
  Upload,
  RotateCcw,
  ChevronDown,
} from "lucide-react";
import {
  activitySchema,
  actions,
  type Activity,
  type DiscoverySummary,
} from "./activity";
import { hiring } from "../preview/pipeline/sources";
import example from "./example-activity.json";
import { Rehearsal } from "./rehearsal";
import { FactoryView, repairHeading } from "./factory-view";
import factoryExample from "./example-factory.json";
import dailyExample from "./example-daily.json";
import { DailyView } from "./daily-view";
import audiencesExample from "./example-audiences.json";
import { AudiencesView } from "./audiences-view";
import { useReportFile } from "./follow-report";
import { RecoveryView } from "./recovery-view";
import recoveryExample from "./example-recovery.json";
import rewriteExample from "./example-rewrite.json";
import { ResearchQueue } from "./rewrite-view";
import type { Graph } from "./contract";
import boardExample from "./example-boards.json";
const boardDemo = activitySchema.parse(boardExample);
const factoryDemo = activitySchema.parse(factoryExample);
const dailyDemo = activitySchema.parse(dailyExample);
const audiencesDemo = activitySchema.parse(audiencesExample);

const demo = activitySchema.parse(example);
const recoveryDemo = activitySchema.parse(recoveryExample);
const rewriteDemo = activitySchema.parse(rewriteExample);
const examples = {
  "work-log": { title: "Rollback", report: demo },
  sources: { title: "Source", report: boardDemo },
  recovery: { title: "Recovery", report: recoveryDemo },
  rewrite: { title: "Rewrite", report: rewriteDemo },
};
const date = (iso: string | number) =>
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
    case "software watching":
      return "Held disputed job titles";
    case "software isolated":
      return "Confirmed the same title conflict again";
    case "software testing":
      return "Started testing a title fix";
    case "software review":
      return "Verified a reversible patch for review";
    case "software blocked":
      return "Kept the current code after a blocked repair";
    case "software stopped":
      return "Stopped work on the title fix";
    case "software resolved":
      return "Cleared the title conflict";
    case "software unavailable":
      return "Could not inspect the title policy";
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
    case "roles reviewed":
      return (
        "Reviewed " +
        num(event.count ?? 0) +
        (event.count === 1 ? " hiring match" : " hiring matches")
      );
    case "research completed":
      return (
        "Completed research for " +
        num(event.count ?? 0) +
        (event.count === 1 ? " company" : " companies")
      );
    case "research failed":
      return (
        "Research failed for " +
        num(event.count ?? 0) +
        (event.count === 1 ? " company" : " companies")
      );
    case "research interrupted":
      return (
        "Research interrupted for " +
        num(event.count ?? 0) +
        (event.count === 1 ? " company" : " companies")
      );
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
type Stop = [number, string, string];

function FirstStops({ rows }: { rows: Stop[] }) {
  return (
    <dl className="wa-source-stops">
      {rows.map(
        ([count, reason, next]) =>
          count > 0 && (
            <div key={reason}>
              <dt>
                <b>{num(count)}</b> {reason}
              </dt>
              <dd>{next}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

function Discovery({
  data,
  expanded,
}: {
  data: DiscoverySummary;
  expanded: boolean;
}) {
  const stops: Stop[] = Object.entries(data.reasons).map(([id, count]) => {
    const rule = hiring.checks.find((check) => check.id === id);
    if (id === "hold")
      return [
        count,
        "Suppression or prior contact",
        "Check the hold history before any further work.",
      ];
    if (id === "uk")
      return [
        count,
        "UK location unconfirmed",
        "Verify that the role can be based in the UK.",
      ];
    return [
      count,
      rule?.reason ?? "Outside target segment",
      rule?.next ?? "Review the audience criteria.",
    ];
  });
  return (
    <details className="wa-discovery" open={expanded}>
      <summary>
        <span>Employer boards</span>
        <small>
          {num(data.healthy)} of {num(data.boards)} current
        </small>
        <ChevronDown />
      </summary>
      <div className="wa-source-health">
        {num(data.failed)} failed · {num(data.stale)} stale ·{" "}
        {num(data.missing)} missing
        {!!data.titleConflicts && (
          <> · {num(data.titleConflicts)} title conflicts quarantined</>
        )}
      </div>
      <dl className="wa-source-totals">
        {(
          [
            ["Matching postings", data.matching, data.postings],
            ["Matched companies", data.matched, data.companies],
            ["Eligible companies", data.eligible, data.matched],
          ] as const
        ).map(([label, count, total]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {num(count)} <small>of {num(total)}</small>
            </dd>
          </div>
        ))}
      </dl>
      <small>
        {num(data.duplicates)} duplicates removed · {num(data.ignored)} listings
        ignored
      </small>
      {data.people && (
        <section className="wa-people" aria-label="People checks">
          <h4>People · {num(data.people.checked)} companies checked</h4>
          <p>
            {num(data.people.ready)} ready for review ·{" "}
            {num(data.people.approved)} approved · {num(data.people.declined)}{" "}
            declined
          </p>
          <FirstStops
            rows={[
              [
                data.people.missing,
                "Missing owner",
                "Add verified evidence for this team.",
              ],
              [
                data.people.ambiguous,
                "Ambiguous owner",
                "Resolve competing matches.",
              ],
              [
                data.people.expired,
                "Expired evidence",
                "Refresh the dated sources.",
              ],
              [
                data.people.unproven,
                "Insufficient proof",
                "Check two independent publishers.",
              ],
              [
                data.people.restricted,
                "Restricted route",
                "Keep the restriction in place.",
              ],
            ]}
          />
          <small>
            These counts cover directory checks only. A match still needs final
            draft review.
          </small>
        </section>
      )}
      {data.companies > data.matched && (
        <>
          <h4>Companies without a confirmed match</h4>
          <FirstStops
            rows={[
              [
                data.unavailable,
                "Board unavailable",
                "Restore coverage before deciding whether roles are open.",
              ],
              [data.empty, "No published openings", "Watch for new listings."],
              [
                data.unmatched,
                "No matching title",
                "Check the approved role titles.",
              ],
            ]}
          />
        </>
      )}
      {data.matched > 0 && (
        <>
          <h4>Matched companies</h4>
          <p>
            {num(data.eligible)} eligible · {num(data.held)} held ·{" "}
            {num(data.research)} need research · {num(data.excluded)} excluded
          </p>
          {data.matched > data.eligible && (
            <>
              <small>First reason each company stopped</small>
              <FirstStops rows={stops} />
            </>
          )}
        </>
      )}
    </details>
  );
}

function Research({
  progress,
  sample,
  affected,
}: {
  affected: boolean;
  sample: boolean;
  progress: NonNullable<Activity["rounds"][number]["research"]>;
}) {
  const {
    completed,
    available,
    pending,
    running,
    failed,
    interrupted,
    sessions,
  } = progress;
  const withheld = completed - available;
  return (
    <details className="wa-research">
      <summary>
        <span>Agent research</span>
        <span>
          {num(completed)} completed · {num(available)} available
        </span>
        <ChevronDown />
      </summary>
      <dl>
        {(
          [
            ["Pending now", pending],
            ...(progress.isolated === undefined
              ? []
              : [["Isolated", progress.isolated] as const]),
            ["Running", running],
            ["Withheld", withheld],
            ["Failed", failed],
            ["Interrupted", interrupted],
            ["Sessions reserved", sessions],
          ] as const
        ).map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{num(count)}</dd>
          </div>
        ))}
      </dl>
      {sample && (
        <p>
          Three agents researched one fictional company per round. The
          experiment totals use simulated outcomes.
        </p>
      )}
      {withheld > 0 && (
        <p>
          Completed results can be withheld after contact, a hold or a
          suspension.
        </p>
      )}
      {(failed > 0 || interrupted > 0) && (
        <p>
          {affected
            ? "Keep failed and interrupted companies out of the queue. Check the recovery timeline."
            : "Inspect failed and interrupted sessions before retrying. A provider call may have started."}
        </p>
      )}
    </details>
  );
}

function Priorities({ report }: { report: Activity }) {
  const { allowance: budget } = report;
  const ready = report.rounds.at(-1)?.research?.available ?? 0;
  const priority =
    report.mode === "rehearsal"
      ? "Check the steps and tool access in Test flow before you use this workflow. This rehearsal did not measure buyer responses."
      : report.factory?.state === "review"
        ? "Confirm that the change preserves the # and + in job titles and still matches whole words. Check the original failures before approving any change."
        : report.recovery?.rewrites?.cases.length && ready
          ? "Review the available research against the exact draft. Keep earlier withdrawals in place and never retry a failed company."
          : report.recovery?.cases.length
            ? "Review the affected steps. Never retry a failed or interrupted company. Keep any withdrawn packets out of review."
            : report.phase === "lesson revoked"
              ? "Review the corrected outcome before using the previous winner. Keep dependent drafts on hold."
              : ready
                ? "Review " +
                  num(ready) +
                  (ready === 1 ? " research packet." : " research packets.") +
                  " Check the evidence against the exact draft."
                : "Recheck permissions, evidence dates and holds. Verify contact coverage and outcome attribution.";
  const investigate = report.rounds.reduce(
    (sum, round) =>
      sum + (round.research?.failed ?? 0) + (round.research?.interrupted ?? 0),
    0,
  );
  return (
    <div className="wa-priorities">
      <h4>
        {report.mode === "rehearsal" ? "What to check" : "Today’s priorities"}
      </h4>
      {investigate > 0 && (
        <p>
          <b>
            Investigate {num(investigate)} failed or interrupted{" "}
            {investigate === 1 ? "case" : "cases"}.
          </b>
        </p>
      )}
      <p>{priority}</p>
      {!!report.discovery?.people?.ready &&
        ["observing", "ready", "needs companies", "inconclusive"].includes(
          report.phase,
        ) && (
          <p>
            Check {num(report.discovery.people.ready)}{" "}
            {report.discovery.people.ready === 1
              ? "hiring match"
              : "hiring matches"}{" "}
            in People.{" "}
            {report.mode === "example" ? (
              "This example uses fictional records."
            ) : (
              <>
                Export the current sheet with{" "}
                <code>review-roles mission.json</code>.
              </>
            )}
          </p>
        )}
      {budget && (
        <div className="wa-allowance">
          <small>Specialist sessions reserved</small>
          <p>
            <b>
              {num(budget.usedToday)} of {num(budget.daily)}
            </b>{" "}
            today
            {" · "}
            <b>
              {num(budget.used)} of {num(budget.total)}
            </b>{" "}
            total
          </p>
          {report.mode === "rehearsal" ? (
            <small>No paid calls.</small>
          ) : budget.used === budget.total ? (
            <small>
              {budget.total
                ? "Total allowance reached."
                : "No specialist sessions authorized."}
            </small>
          ) : budget.usedToday === budget.daily ? (
            <small>Daily allowance reached.</small>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Experiment({
  trial,
  paused,
  sample,
  affected,
}: {
  affected: boolean;
  sample: boolean;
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
        {["Eligible", "Needs research", "Excluded", "Held"].map((label, i) => (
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
      {trial.research && (
        <Research
          progress={trial.research}
          sample={sample}
          affected={affected}
        />
      )}
      {!trial.audiences && (
        <>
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
            {affected ? (
              "Recovery affected this round. Its outcome cannot be promoted."
            ) : trial.selection !== "none" &&
              trial.selection !== trial.decision ? (
              <>
                <RotateCcw /> Previously chose {trial.selection}. Current result
                is {trial.decision}.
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
        </>
      )}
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
export function ActivityView({
  graph,
  close,
  initial,
}: {
  graph: Graph;
  close: () => void;
  initial: keyof typeof examples | "factory" | "daily" | "audiences";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [report, set] = useState(
      initial === "audiences"
        ? audiencesDemo
        : initial === "daily"
          ? dailyDemo
          : initial === "factory"
            ? factoryDemo
            : examples[initial].report,
    ),
    [selected, pick] = useState(0),
    [error, warn] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const sample = report === demo || report === boardDemo,
    rehearsal = report.mode === "rehearsal",
    revoked = report.phase === "lesson revoked";
  const builtIn = sample || report === recoveryDemo || report === rewriteDemo;
  const edits = report.recovery?.rewrites?.cases;
  const latest = report.rounds.at(-1);
  const resumed =
    report.phase === "observing" &&
    report.recovery?.cases.find(
      (item) =>
        item.round === report.rounds.length &&
        edits?.some((edit) => edit.id === item.id && edit.state === "active"),
    );
  const rolledBack =
    report.mode === "example" &&
    !edits?.length &&
    report.recovery?.cases.find((item) => item.state === "rolled back");
  const trial = report.rounds[selected];
  const comparing =
    trial?.audiences &&
    !report.factory &&
    !report.recovery &&
    !report.daily &&
    (report.phase === "observing" || report.phase === "inconclusive");
  const hour = 3_600_000;
  const nextCheck =
    report.daily?.nextAt ??
    (Math.floor(Date.parse(report.checked) / hour) + 1) * hour;
  const [generation, resetInspection] = useState(0);
  function replace(next: Activity, update = false) {
    resetInspection((n) => n + 1);
    if (!update) ref.current?.querySelector(".wa-scroller")?.scrollTo(0, 0);
    set(next);
    const changed = next.rounds.findIndex(
      (t) => t.selection !== "none" && t.selection !== t.decision,
    );
    const last = Math.max(0, next.rounds.length - 1);
    if (update) pick((n) => Math.min(n, last));
    else if (changed >= 0) pick(changed);
    else pick(next.mode === "example" && next.rounds[0]?.audiences ? 0 : last);
    warn("");
  }
  const file = useReportFile(replace, warn);
  function showExample(hash: string, next: Activity) {
    file.cancel();
    history.replaceState(null, "", "#" + hash);
    replace(next);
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
          {rehearsal
            ? "Offline rehearsal"
            : report.mode === "example"
              ? "Offline example"
              : "Local snapshot"}
        </span>
        <div className="wa-controls line push">
          {file.control}
          <button className="quiet" aria-label="Close work log" onClick={close}>
            <X />
          </button>
        </div>
      </header>
      {file.notice && (
        <div className="wa-follow-status" role="status">
          {file.notice}
        </div>
      )}
      <div className="wa-scroller">
        <article>
          <div className="wa-checks">
            <small>Last check · {date(report.checked)} UTC</small>
            {report.daily ? (
              <small>
                Next check if running ·{" "}
                <time dateTime={report.daily.nextAt}>
                  {date(nextCheck)} UTC
                </time>
              </small>
            ) : rehearsal ||
              (report.mode === "example" &&
                (report.recovery || report.factory || comparing)) ? (
              <small>Finished · No follow-up scheduled</small>
            ) : (
              <small>Next check if running · {date(nextCheck)} UTC</small>
            )}
          </div>
          <h2>
            {comparing
              ? "Compare audiences"
              : report.daily && !report.factory && !revoked
                ? "Daily research plan"
                : report.factory
                  ? repairHeading[report.factory.state]
                  : rehearsal
                    ? "Your workflow reached manual review"
                    : resumed
                      ? "Eve revised step " +
                        resumed.step +
                        " and resumed research"
                      : rolledBack
                        ? "Eve rolled back a change to step " + rolledBack.step
                        : sample && revoked
                          ? "A late opt-out put the next round on hold"
                          : report.phase === "needs companies" &&
                              report.discovery?.people?.ready
                            ? "Hiring matches need review"
                            : sample && report.discovery
                              ? num(report.discovery.eligible) +
                                " companies qualify for review"
                              : revoked
                                ? "An earlier result changed"
                                : report.phase}
          </h2>
          <p>
            {comparing ? (
              <>
                {report.mode === "example" && "These outcomes are fictional. "}
                Focus companies match segments chosen before assignment. All
                other eligible companies form the second audience.
              </>
            ) : report.daily && !report.factory && !revoked ? (
              report.mode === "example" ? (
                "This example uses fictional companies and scripted decisions. No messages were sent or scheduled."
              ) : (
                "This snapshot records Eve’s plan and research attempts at the last check. Only available packets can be reviewed."
              )
            ) : report.factory ? (
              report.mode === "example" ? (
                "In this fictional run, a search for C++ Engineer also matched C# Engineer. Studio held the disputed postings and kept companies with other verified roles in the experiment."
              ) : (
                "Removing # and + can make C# Engineer and C++ Engineer look identical. Only disputed postings are kept out of research by this check."
              )
            ) : rehearsal ? (
              num(trial.research!.sessions) +
              (trial.research!.sessions === 1 ? " agent ran" : " agents ran") +
              " on one fictional company using scripted responses. The two draft versions were compared on " +
              num(trial.intake.review) +
              " eligible companies. Nothing was sent."
            ) : resumed ? (
              report.mode === "example" ? (
                "Eve used fictional companies and scripted replies to test one change. Nothing was sent."
              ) : (
                "Eve changed one step after a response rule failed. Earlier withdrawals remain in force. New packets require human review."
              )
            ) : rolledBack ? (
              "This fictional run shows how Eve tested a change and withdrew it. No paid calls or messages were made."
            ) : sample && revoked ? (
              "B produced more qualified replies. A later opt-out raised its opt-out rate above A’s, so Eve restored the original baseline and withheld the " +
              num(report.rounds[1].intake.review) +
              " drafts in round 2."
            ) : report.discovery?.people &&
              report.phase === "needs companies" ? (
              <>
                {report.mode === "example" ? "In this fictional run, " : ""}
                {num(report.discovery.people.checked)} companies checked.{" "}
                {num(report.discovery.eligible)} qualified. More companies must
                qualify before an experiment can start.
              </>
            ) : sample && report.discovery ? (
              "From " +
              num(report.discovery.postings) +
              " fictional job postings, " +
              num(report.discovery.matched) +
              " companies matched the role criteria. One eligible company went through all three agents. Nothing was sent."
            ) : report.mode === "example" ? (
              "This imported example uses fictional companies and outcomes. No live follow-up is scheduled."
            ) : (
              actions[report.phase]
            )}
          </p>
          {report === demo && (
            <div className="line wa-example-links">
              <button
                className="wa-repair-link"
                onClick={() => showExample("daily", dailyDemo)}
              >
                See daily plan <ArrowRight />
              </button>
              <button
                className="wa-repair-link"
                onClick={() => showExample("audiences", audiencesDemo)}
              >
                Compare audiences <ArrowRight />
              </button>
            </div>
          )}
          {report === boardDemo && (
            <button
              className="wa-repair-link"
              onClick={() => showExample("factory", factoryDemo)}
            >
              See software repair <ArrowRight />
            </button>
          )}
        </article>
        <div className="wa-columns">
          <section>
            {report.daily && (
              <DailyView
                key={"daily-" + generation}
                daily={report.daily}
                rounds={report.rounds}
                date={date}
              />
            )}
            {report.factory && (
              <FactoryView
                key={"factory-" + generation}
                data={report.factory}
                date={date}
              />
            )}
            {!!edits?.length && latest && (
              <ResearchQueue
                round={latest}
                roundNumber={report.rounds.length}
              />
            )}
            {report.recovery && (
              <RecoveryView
                key={generation}
                example={report === rewriteDemo}
                rounds={report.rounds}
                data={report.recovery}
                date={date}
                waiting={report.rounds.at(-1)?.research?.isolated ?? 0}
              />
            )}
            {report.discovery && (
              <Discovery
                data={report.discovery}
                expanded={!report.factory && (sample || !trial)}
              />
            )}
            {trial && !rehearsal && (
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
            )}
            {trial?.audiences && !rehearsal && (
              <AudiencesView report={report} selected={selected} />
            )}
            {rehearsal ? (
              <Rehearsal
                graph={graph}
                report={report}
                key={report.rehearsal!.revision}
              />
            ) : trial ? (
              <Experiment
                trial={trial}
                affected={
                  report.recovery?.cases.some(
                    (item) => item.round === selected + 1,
                  ) ?? false
                }
                sample={sample}
                paused={revoked && selected > 0}
              />
            ) : (
              <p>No experiment has been registered yet.</p>
            )}
          </section>
          <section className="wa-history">
            <Priorities report={report} />
            {report.work.length > 0 && <h4>Recent decisions</h4>}
            <ol>
              {report.work.map((ev, i) => (
                <li key={i}>
                  <small>{date(ev.at)} UTC</small>
                  {rehearsal &&
                  ev.action === "check" &&
                  ev.phase === "observing"
                    ? "Compared two drafts"
                    : message(ev, report.mode === "example")}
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
                void file.read(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          {report === dailyDemo || report === audiencesDemo ? (
            <button
              className="quiet"
              onClick={() => showExample("work-log", demo)}
            >
              Back to work log
            </button>
          ) : report === factoryDemo ? (
            <button
              className="quiet"
              onClick={() => showExample("sources", boardDemo)}
            >
              Back to source example
            </button>
          ) : builtIn ? (
            Object.entries(examples).map(
              ([hash, { title, report: next }]) =>
                next !== report && (
                  <button
                    key={hash}
                    className="quiet wa-example"
                    aria-label={title + " example"}
                    onClick={() => showExample(hash, next)}
                  >
                    <span>
                      {title}
                      <span> example</span>
                    </span>
                  </button>
                ),
            )
          ) : (
            <button
              className="quiet"
              onClick={() => showExample("work-log", demo)}
            >
              Show example
            </button>
          )}
          <small className="push">
            {rehearsal
              ? "Fictional inputs · "
              : report.mode === "example"
                ? "Fictional outcomes · "
                : ""}
            {report.sessions}{" "}
            {report.daily ? "experiment planning" : "planning"}{" "}
            {report.sessions === 1 ? "session" : "sessions"}
          </small>
        </div>
        {error && <p role="alert">{error}</p>}
      </footer>
    </dialog>
  );
}

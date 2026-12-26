import { ChevronDown } from "lucide-react";
import type { Daily } from "./daily";
import type { Activity } from "./activity";

type Day = Daily["days"][number];
const num = (value: number) => value.toLocaleString("en-US");
const dayLabel = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const states = {
  planning: "Planning",
  blocked: "Blocked",
  working: "In progress",
  reached: "Target reached",
  deferred: "Deferred",
  suspended: "Suspended",
  limited: "Limit reached",
  closed: "Closed",
};
const orders = {
  balanced: "Balance A and B",
  assigned: "Follow assignment order",
  wait: "Wait for review",
};
const reasons = {
  coverage: "Give both groups research coverage without changing assignments.",
  backlog: "Work through the queue in its existing order.",
  quality: "Check a smaller sample for quality before expanding research.",
  risk: "Review the risk before starting more work.",
  unavailable: "No planning decision was recorded.",
};
const issues = {
  permission:
    "This session lacks permission to plan and run mission research. Check the operator grants.",
  assessment:
    "No valid decision was saved. Check for changed inputs or an interrupted planning session.",
  "planning allowance":
    "The daily or lifetime planning allowance has been used. Check the remaining sessions.",
  "research capacity":
    "Check the research allowance and recent failures. No full agent path can start right now.",
  "empty queue":
    "No eligible companies are waiting for research. Check the intake decisions.",
  route:
    "No safe research path could start. Check isolated steps, evidence and remaining sessions.",
  recheck:
    "Research is suspended. Review the latest mission check before resuming.",
};
const changes = {
  opened: "Day opened",
  planned: "Target set",
  blocked: "Plan blocked",
  deferred: "Research deferred",
  started: "Research started",
  completed: "Completed",
  failed: "Failed",
  interrupted: "Interrupted",
  reached: "Target reached",
  suspended: "Suspended",
  resumed: "Resumed",
  limited: "Limit reached",
  closed: "Day closed",
};

type FormatDate = (iso: string) => string;
function DayEvidence({ entry, date }: { entry: Day; date: FormatDate }) {
  return (
    <>
      <dl className="wa-source-totals">
        <div>
          <dt>Target</dt>
          <dd>{num(entry.target)}</dd>
        </div>
        <div>
          <dt>Attempted</dt>
          <dd>{num(entry.a + entry.b)}</dd>
        </div>
        <div>
          <dt>Completed</dt>
          <dd>{num(entry.completed)}</dd>
        </div>
      </dl>
      <p className="wa-day-outcomes">
        {num(entry.failed)} failed · {num(entry.interrupted)} interrupted ·{" "}
        {num(entry.running)} running at last check
      </p>
      <p>
        Every start counts toward the target, including failures and
        interruptions.
      </p>
      <div className="wa-day-choice">
        <div className="line">
          <b>
            {entry.reason === "unavailable"
              ? "Waiting for a plan"
              : orders[entry.order]}
          </b>
          <span className="push">
            Attempts · A {num(entry.a)} · B {num(entry.b)}
          </span>
        </div>
        <p>{entry.issue ? issues[entry.issue] : reasons[entry.reason]}</p>
        <p>
          At planning, Eve had capacity for {num(entry.capacity)} of{" "}
          {num(entry.waiting)} waiting companies.
        </p>
        {entry.lesson !== "none" && (
          <p>
            {entry.lesson === "retained"
              ? "The prior plan kept the control."
              : "At planning time the earlier comparison favored " +
                entry.lesson +
                "."}
          </p>
        )}
      </div>
      <details className="wa-day-events">
        <summary>
          <span>Review activity</span>
          <small className="push">
            {num(entry.checks)} hourly {entry.checks === 1 ? "check" : "checks"}
          </small>
          <ChevronDown />
        </summary>
        <small>
          First check {date(entry.firstAt)} · Last check {date(entry.lastAt)}{" "}
          UTC
        </small>
        <ol aria-label="Daily activity">
          {entry.events.map((event, i) => (
            <li key={i}>
              <span>
                {changes[event.action]}
                {event.count > 0 && " · " + num(event.count)}
              </span>
              <time dateTime={event.at}>{date(event.at)} UTC</time>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}

export function DailyView({
  daily,
  rounds,
  date,
}: {
  daily: Daily;
  rounds: Activity["rounds"];
  date: FormatDate;
}) {
  const [current, ...past] = daily.days;
  const latest = rounds.at(-1);
  const research = latest?.research;
  return (
    <section className="wa-daily" aria-label="Daily research">
      {current ? (
        <>
          <div className="wa-day-heading line">
            <h4>
              <time dateTime={current.day}>{dayLabel(current.day)}</time> ·
              Round {current.round}
            </h4>
            <span className="wa-badge push">{states[current.state]}</span>
          </div>
          <DayEvidence entry={current} date={date} />
        </>
      ) : (
        <p>No daily plan has been recorded yet.</p>
      )}
      {latest && research && (
        <div className="wa-day-review">
          <b>
            Round {rounds.length} · {num(research.available)}{" "}
            {research.available === 1 ? "packet" : "packets"} available for
            manual review
          </b>
          <p>
            {num(research.completed - research.available)} completed but
            withheld · {num(latest.intake.held)} held at intake
          </p>
        </div>
      )}
      {past.length > 0 && (
        <section className="wa-past-days" aria-label="Previous days">
          <h4>Previous days</h4>
          {past.map((entry) => (
            <details key={entry.day + "-" + entry.round}>
              <summary>
                <span>
                  <time dateTime={entry.day}>{dayLabel(entry.day)}</time>
                  <small>
                    Round {entry.round} · {states[entry.state]}
                  </small>
                </span>
                <span className="push">
                  {num(entry.a + entry.b)} of {num(entry.target)} attempted
                  <small>{num(entry.completed)} completed</small>
                </span>
                <ChevronDown />
              </summary>
              <DayEvidence entry={entry} date={date} />
            </details>
          ))}
        </section>
      )}
      <p className="wa-day-limit">
        Daily planning sessions reserved ·{" "}
        <b>
          {num(daily.usedToday)} of {num(daily.daily)}
        </b>{" "}
        today
        {" · "}
        <b>
          {num(daily.used)} of {num(daily.total)}
        </b>{" "}
        total
      </p>
    </section>
  );
}

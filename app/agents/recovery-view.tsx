import type { Activity } from "./activity";
import { ChevronDown } from "lucide-react";
import type { Incident, Recovery } from "./recovery";
import { RewriteView } from "./rewrite-view";

const failures = {
  long: "The response exceeded 2,000 characters.",
  empty: "The response contained no usable text.",
  tool: "The agent made an invalid tool call.",
  runtime: "The agent session failed.",
};

const rules = {
  brief: "Eve tried a shorter response.",
  "one fact": "Eve asked for a single fact.",
  none: "No new rule was applied.",
};

function nextStep(item: Incident) {
  switch (item.reason) {
    case "regression":
      return "The failure returned. Keep this step isolated and review its instructions.";
    case "interrupted":
      return "The check was interrupted. Inspect the session log before changing this step.";
    case "unsupported":
      return item.cause === "tool"
        ? "Review the invalid call against the allowed tools. Keep permissions unchanged."
        : "Inspect the runtime failure. A response rule cannot resolve it.";
    case "inconclusive":
      return "The tests did not establish a fix. Review the response requirements.";
    case "operator":
      return "An operator stopped recovery. Review the case before changing this step.";
    case "waiting":
      return "Check the separate recovery allowance. The affected step is isolated.";
    case "testing":
      return "Wait for both sample checks before trying the change on a new company.";
    case "verified":
      return item.state === "trial"
        ? "Watch the first new company for a repeat failure."
        : "Check the new packets against the original evidence before review.";
  }
}

const count = (n: number) => n.toLocaleString("en-US");
const label = (state: string) => state[0].toUpperCase() + state.slice(1);

export function RecoveryView({
  data,
  date,
  waiting,
  rounds,
  example,
}: {
  rounds: Activity["rounds"];
  example: boolean;
  data: Recovery;
  waiting: number;
  date: (iso: string) => string;
}) {
  const revisions = new Map(
    data.rewrites?.cases.map((edit) => [edit.id, edit] as const),
  );
  const lastChange = (item: Incident) =>
    Date.parse(revisions.get(item.id)?.at ?? item.at);
  const cases = [...data.cases].sort((a, b) => lastChange(b) - lastChange(a));
  return (
    <section className="wa-recovery" aria-label="Agent recovery">
      <h4>Agent recovery</h4>
      <p className="wa-recovery-budget">
        Recovery sessions reserved ·{" "}
        <b>
          {count(data.usedToday)} of {count(data.daily)}
        </b>{" "}
        today
        {" · "}
        <b>
          {count(data.used)} of {count(data.total)}
        </b>{" "}
        total
      </p>
      {data.rewrites && (
        <p className="wa-recovery-budget">
          Revision sessions reserved ·{" "}
          <b>
            {count(data.rewrites.usedToday)} of {count(data.rewrites.daily)}
          </b>{" "}
          today
          {" · "}
          <b>
            {count(data.rewrites.used)} of {count(data.rewrites.total)}
          </b>{" "}
          total
        </p>
      )}
      {waiting > 0 && (
        <p>
          <b>
            {count(waiting)} {waiting === 1 ? "company is" : "companies are"}{" "}
            waiting
          </b>{" "}
          for a step to be fixed.
        </p>
      )}
      {!cases.length && <p>No recovery cases recorded.</p>}
      {cases.map((item, i) => {
        const history = data.events.filter((e) => e.id === item.id);
        const withdrawn =
          item.state === "rolled back" || item.state === "stopped";
        const edit = revisions.get(item.id);
        const original = (
          <>
            <p>
              {failures[item.cause]} {rules[item.rule]}
            </p>
            {item.rule !== "none" && (
              <>
                <small>
                  Checks on two fictional examples and results for new companies
                </small>
                <dl className="wa-source-totals">
                  <div>
                    <dt>Fault reproduced</dt>
                    <dd>
                      {item.reproduced} <small>of 2</small>
                    </dd>
                  </div>
                  <div>
                    <dt>New rule passed</dt>
                    <dd>
                      {item.passed} <small>of 2</small>
                    </dd>
                  </div>
                  <div>
                    <dt>{edit ? "Earlier packets" : "New packets"}</dt>
                    <dd>{count(item.successes)}</dd>
                  </div>
                </dl>
              </>
            )}
            <ol aria-label="Recovery timeline">
              {history.map((event) => (
                <li key={event.state}>
                  {label(event.state)}
                  <time dateTime={event.at}>{date(event.at)} UTC</time>
                </li>
              ))}
            </ol>
            {(!edit || (withdrawn && item.successes > 0)) && (
              <div className="wa-recovery-next">
                {withdrawn && item.successes > 0 && (
                  <b>
                    {count(item.successes)}{" "}
                    {item.successes === 1
                      ? "packet withdrawn."
                      : "packets withdrawn."}{" "}
                  </b>
                )}
                {!edit && (
                  <>
                    {nextStep(item)} <small>Case {item.id}</small>
                  </>
                )}
              </div>
            )}
          </>
        );
        return (
          <details key={item.id} open={i === 0}>
            <summary>
              <span>
                Round {item.round} · Step {item.step}
              </span>
              <span className="wa-badge push">
                {edit ? "Revision " + edit.state : label(item.state)}
              </span>
              <ChevronDown />
            </summary>
            {edit ? (
              <RewriteView
                edit={edit}
                original={item}
                date={date}
                round={rounds[item.round - 1]}
                example={example}
              >
                {original}
              </RewriteView>
            ) : (
              original
            )}
          </details>
        );
      })}
    </section>
  );
}

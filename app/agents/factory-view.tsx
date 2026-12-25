import { ChevronDown } from "lucide-react";
import { expression, type Factory } from "./factory";

const count = (n: number) => n.toLocaleString("en-US");

export const repairHeading = {
  watching: "The title checks disagreed",
  isolated: "Ambiguous job titles are on hold",
  testing: "Eve is testing a job title fix",
  review: "A job title fix needs human review",
  blocked: "The job title repair is blocked",
  stopped: "The operator stopped the job title repair",
  resolved: "The title conflict has cleared",
};

const guidance = {
  watching: "Check the next source update to see whether the problem returns.",
  isolated:
    "Keep the affected listings out of research while the matching rule is checked.",
  testing: "Wait for the title tests to finish before considering a change.",
  review:
    "Review the isolated patch and decide whether to accept it. Nothing has been merged.",
  blocked:
    "Inspect the failed checks and remaining allowance before another attempt.",
  stopped: "Leave the change on hold and review the reason for stopping it.",
  resolved: "Check the next source update for further conflicts.",
};

function result(failed: number, checks: number) {
  return failed
    ? count(failed) + " of " + count(checks) + " failed"
    : count(checks) + " of " + count(checks) + " passed";
}

export function FactoryView({
  data,
  date,
}: {
  data: Factory;
  date: (iso: string) => string;
}) {
  const { patch, proposals } = data;
  return (
    <section className="wa-factory" aria-label="Software repair">
      <dl className="wa-source-totals">
        <div>
          <dt>Postings quarantined</dt>
          <dd>{count(data.affected)}</dd>
        </div>
        <div>
          <dt>Checks affected</dt>
          <dd>{count(data.observations)}</dd>
        </div>
        <div>
          <dt>Proposals tested</dt>
          <dd>{count(proposals.length)}</dd>
        </div>
      </dl>
      <small>
        First seen <time dateTime={data.firstAt}>{date(data.firstAt)}</time>
        {data.lastAt !== data.firstAt && (
          <>
            {" "}
            · Last seen <time dateTime={data.lastAt}>{date(data.lastAt)}</time>
          </>
        )}{" "}
        UTC
      </small>
      <div className="wa-title-tests">
        <div className="line">
          <b>Current logic</b>
          <span className="push">{result(data.failed, data.checks)}</span>
        </div>
        <code>{expression(data.before)}</code>
        {proposals.map((proposal, i) => {
          const selected = patch?.revision === proposal.revision;
          const title = (
            <>
              <b>Proposal {i + 1}</b>
              <span className="push">
                {result(proposal.failed, data.checks)}
              </span>
            </>
          );
          const code = (
            <code>
              {expression(proposal.program)
                .split(/([+#]{2,})/)
                .map((text, index) =>
                  index % 2 ? <mark key={index}>{text}</mark> : text,
                )}
            </code>
          );
          return selected ? (
            <div key={proposal.revision} className="wa-selected-code">
              <div className="line">{title}</div>
              {code}
            </div>
          ) : (
            <details key={proposal.revision}>
              <summary>
                {title}
                <ChevronDown />
              </summary>
              {code}
              <small>Revision {proposal.revision}</small>
            </details>
          );
        })}
      </div>
      <div className="wa-code-decision">
        {patch ? (
          <>
            <b>Patch {patch.ticket}</b>
            <p>
              Revision {patch.revision} passed {count(patch.verified)} checks.
              Studio verified that the patch can be reversed.
            </p>
          </>
        ) : (
          <b>Case {data.id}</b>
        )}
        <div>{guidance[data.state]}</div>
      </div>
      <p>
        Repair sessions reserved ·{" "}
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
    </section>
  );
}

import { InspectEdit } from "./inspect-edit";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Activity } from "./activity";
import type { Rewrite } from "./rewrite";
import type { Incident } from "./recovery";

const count = (n: number) => n.toLocaleString("en-US");

// Queue totals apply to the entire round. A packet can involve several edits.
export function ResearchQueue({
  round,
  roundNumber,
}: {
  round: Activity["rounds"][number];
  roundNumber: number;
}) {
  const progress = round.research;
  if (!progress) return null;
  return (
    <section className="wa-queue" aria-label="Research queue">
      <p>
        Round {roundNumber} · {count(round.intake.review)} eligible companies ·{" "}
        {count(progress.failed)} failed
        {progress.interrupted > 0 &&
          " · " + count(progress.interrupted) + " interrupted"}
        {progress.running > 0 && " · " + count(progress.running) + " running"}
      </p>
      <dl className="wa-source-totals">
        <div>
          <dt>For manual review</dt>
          <dd>{count(progress.available)}</dd>
        </div>
        <div>
          <dt>Pending</dt>
          <dd>{count(progress.pending)}</dd>
        </div>
        <div>
          <dt>Isolated</dt>
          <dd>{count(progress.isolated ?? 0)}</dd>
        </div>
      </dl>
    </section>
  );
}

function guidance(edit: Rewrite) {
  switch (edit.state) {
    case "active":
      return "Check the source against each available packet before approving the exact draft.";
    case "testing":
      return "Wait for both sample checks to finish.";
    case "trial":
      return "Check the first complete packet from a new eligible company.";
    case "stopped":
      return "An operator stopped the revision. Keep its packets out of review.";
    case "rolled back":
      return "The revision was withdrawn. Inspect the failed session before making another change.";
    case "blocked":
      return edit.reason === "interrupted"
        ? "Testing was interrupted. Inspect the session log."
        : "The checks did not confirm a fix. Review the evidence requirement.";
  }
}

export function RewriteView({
  edit,
  original,
  date,
  children,
  round,
  example,
}: {
  round: Activity["rounds"][number];
  example: boolean;
  edit: Rewrite;
  original: Incident;
  date: (iso: string) => string;
  children: ReactNode;
}) {
  const withdrawn = edit.state === "rolled back" || edit.state === "stopped";
  return (
    <section className="wa-rewrite" aria-label="Revised step">
      <p>
        {original.reason === "regression"
          ? original.rule === "brief"
            ? "The shorter response rule failed again."
            : "The first rule failed again."
          : "The first rule did not resolve the incident."}{" "}
        <b>
          {count(original.successes)}{" "}
          {original.successes === 1 ? "earlier packet" : "earlier packets"}{" "}
          withdrawn.
        </b>
      </p>
      <div className="wa-version">
        <b>{edit.revision ? "Revision " + edit.revision : "Step revision"}</b>
        <time dateTime={edit.at}>{date(edit.at)} UTC</time>
      </div>
      {edit.tool && (
        <p>
          {edit.tool === "team_owner"
            ? "The revised step must use the Hiring owner tool and match the verified owner and source."
            : "The revised step must use the Role evidence tool and match the verified opening and source."}
        </p>
      )}
      <small>Two fictional checks before testing on new companies</small>
      <dl className="wa-source-totals">
        <div>
          <dt>Fault reproduced</dt>
          <dd>
            {edit.reproduced} <small>of 2</small>
          </dd>
        </div>
        <div>
          <dt>Revision passed</dt>
          <dd>
            {edit.passed} <small>of 2</small>
          </dd>
        </div>
        <div>
          <dt>{withdrawn ? "Packets withdrawn" : "New packets"}</dt>
          <dd>{count(edit.successes)}</dd>
        </div>
      </dl>
      <p>
        {guidance(edit)} <small>Case {edit.id}</small>
      </p>
      {edit.revision && (
        <InspectEdit edit={edit} round={round} example={example} />
      )}
      <details className="wa-earlier">
        <summary>
          Earlier response rule <ChevronDown />
        </summary>
        {children}
      </details>
    </section>
  );
}

import { ChevronDown } from "lucide-react";
import type { Activity } from "./activity";
import { toolLabels } from "./contract";

type Round = Activity["rounds"][number];
type Arm = Round["A"];
type Split = NonNullable<Round["audiences"]>;
const groups = [
  ["focus", "Focus"],
  ["rest", "Other eligible"],
] as const;
const num = (n: number) => n.toLocaleString("en-US");

function decision(trial: Round, split: Split, next?: Round) {
  const { guard, pooled } = split;
  if (guard === "pending")
    return "The observation window is open. This round has no winner yet.";
  const lead =
    pooled === "A" || pooled === "B" ? pooled + " led overall. " : "";
  const retained =
    next?.a === trial.a && trial.decision === "inconclusive"
      ? " The next round kept control A."
      : "";
  if (guard === "reversal") {
    const other = pooled === "B" ? "A" : "B";
    const reversed = groups.filter(([key]) => {
      const { A, B } = split[key];
      const difference = A.qualified * B.assigned - B.qualified * A.assigned;
      return other === "A" ? difference > 0 : difference < 0;
    });
    const why =
      reversed.length === 1 && lead
        ? other +
          " led " +
          (reversed[0][0] === "focus"
            ? "in the focus group."
            : "among other eligible companies.")
        : "An audience favored the opposite result.";
    return lead + why + " No winner." + retained;
  }
  if (guard === "coverage")
    return (
      lead +
      "Too few assigned companies were contacted in at least one audience to choose a winner." +
      retained
    );
  if (guard === "harm")
    return (
      lead +
      "Higher harm in an audience blocked promotion. Check opt-outs, wrong teams and bounces." +
      retained
    );
  if (trial.decision === "inconclusive")
    return "The overall evidence was inconclusive." + retained;
  return (
    lead +
    "Both audiences passed the checks for coverage, harm and conflicting results."
  );
}

function result(arm: Arm) {
  return (
    <td>
      <b>
        {arm.assigned && arm.contacted
          ? ((100 * arm.qualified) / arm.assigned).toFixed(1) + "%"
          : "—"}
      </b>
      <small>
        {num(arm.qualified)} of {num(arm.assigned)}
      </small>
    </td>
  );
}

function Checks({ split }: { split: Split }) {
  return (
    <details>
      <summary>
        Contact coverage and harms <ChevronDown />
      </summary>
      {groups.map(([key, label]) => {
        const { A, B } = split[key];
        return (
          <table aria-label={label + " checks"} key={key}>
            <thead>
              <tr>
                <th>{label}</th>
                <th>A</th>
                <th>B</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Contacted / assigned</th>
                {[A, B].map((arm, i) => (
                  <td key={i}>
                    {num(arm.contacted)} of {num(arm.assigned)}
                  </td>
                ))}
              </tr>
              {(
                [
                  ["Opt-outs", "optOuts"],
                  ["Wrong team", "wrongTeam"],
                  ["Hard bounces", "hardBounces"],
                  ["Conflicting assignments", "contaminated"],
                ] as const
              ).map(([metric, field]) => (
                <tr key={field}>
                  <th scope="row">{metric}</th>
                  <td>{num(A[field])}</td>
                  <td>{num(B[field])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </details>
  );
}

export function AudiencesView({
  report,
  selected,
}: {
  report: Activity;
  selected: number;
}) {
  const trial = report.rounds[selected];
  const split = trial.audiences;
  if (!split) return null;
  const next = report.rounds[selected + 1];
  const start =
    next?.audiences || !report.rounds[selected - 1]?.audiences
      ? selected
      : selected - 1;
  const comparison = report.rounds.slice(
    start,
    start + (next?.audiences || start !== selected ? 2 : 1),
  );
  const affected = report.recovery?.cases.some((c) => c.round === selected + 1);
  return (
    <section className="wa-audiences" aria-label="Audience comparison">
      <p className="wa-audience-note">
        {affected
          ? "Recovery affected this round. Its outcome cannot be promoted."
          : report.phase === "lesson revoked"
            ? "A previous result changed. Keep dependent proposals on hold."
            : decision(trial, split, next)}
      </p>
      <h4>Qualified conversations per assigned company</h4>
      <table aria-label="Qualification by audience">
        <thead>
          <tr>
            <th>Audience</th>
            <th>A · Control</th>
            <th>B · Proposal</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Overall</th>
            {result(trial.A)}
            {result(trial.B)}
          </tr>
          {groups.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {result(split[key].A)}
              {result(split[key].B)}
            </tr>
          ))}
        </tbody>
      </table>
      <Checks key={selected} split={split} />
      <h4>Proposal B · Specialist tools</h4>
      <p>
        After two agents read the role and map the team, each audience gets a
        third specialist and a draft for human review.
      </p>
      <table aria-label="Tools granted to the third specialist">
        <thead>
          <tr>
            <th>Audience</th>
            {comparison.map((_, i) => (
              <th key={i} aria-current={start + i === selected}>
                Round {start + i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {comparison.map((r, i) => (
                <td key={i}>
                  {r.audiences?.[key].tools
                    .map((tool) => toolLabels[tool])
                    .join(" · ") || "None"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>These are permissions. Results measure the whole workflow.</p>
    </section>
  );
}

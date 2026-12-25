import {
  ArrowDown,
  Check,
  CirclePause,
  ChevronRight,
  GitBranch,
  LockKeyhole,
  Plus,
} from "lucide-react";
import type { Op, Step, Person } from "./contract";
import { samples, type Outcome } from "./simulate";
import { actions, actionLine } from "./inspector";

export const flows = ["Find hiring contacts", "Prepare drafts"];

export function LoopList({
  second,
  people,
  paths,
  sample,
  contact,
  goto,
  pick,
}: {
  second: boolean;
  people: Person[];
  paths: Outcome[][];
  sample: number;
  contact?: Person;
  goto: (op: Op) => void;
  pick: (i: number) => void;
}) {
  return (
    <section className="lp-side">
      <h4>Workflows</h4>
      <div className="lp-flowlist">
        {flows.map((name, i) => (
          <button
            className="quiet"
            aria-pressed={Number(second) === i}
            key={name}
            onClick={() => goto(i ? "draft" : "find")}
          >
            <GitBranch />
            <span>{name}</span>
            <ChevronRight className="push" />
          </button>
        ))}
      </div>
      <h4 className="line">
        {second ? "Saved people" : "Sample accounts"}
        <span className="push count">
          {second ? people.length : samples.length}
        </span>
      </h4>
      <div className="lp-samples">
        {second ? (
          people.length ? (
            people.map((p) => (
              <button
                className="quiet"
                key={p.recordId}
                aria-pressed={p === contact}
                onClick={() =>
                  pick(samples.findIndex((s) => s.eventId === p.eventId))
                }
              >
                <span className="lp-avatar">{p.person[0]}</span>
                <div>
                  <b>{p.person}</b>
                  <span>{p.company}</span>
                </div>
              </button>
            ))
          ) : (
            <p>
              No saved people yet. In the first loop, add Save to People and
              simulate your sample accounts.
            </p>
          )
        ) : (
          samples.map((s, i) => {
            const outcome = paths[i].at(-1)!;
            return (
              <button
                className="quiet"
                key={s.company}
                aria-pressed={sample === i}
                onClick={() => {
                  pick(i);
                  goto(outcome.step.operation);
                }}
              >
                <span className="lp-avatar">{s.company[0]}</span>
                <div>
                  <b>{s.company}</b>
                  <span data-result={outcome.status}>
                    {
                      {
                        hold: "On hold",
                        skip: "Filtered out",
                        review: "Needs evidence",
                        ready: "Match",
                      }[outcome.status]
                    }
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
      <div className="lp-foot line">
        <LockKeyhole size={13} />
        Fictional data · Local only
      </div>
    </section>
  );
}

export function StepCards({
  steps,
  outcomes,
  selected,
  canAdd,
  inspect,
  insert,
}: {
  steps: Step[];
  outcomes: Outcome[];
  selected?: Step;
  canAdd: boolean;
  inspect: (op: Op) => void;
  insert: () => void;
}) {
  const contactIndex = steps.map((s) => s.output).lastIndexOf("contact");
  return (
    <>
      {steps.map((s, i) => {
        const meta = actions[s.operation],
          item = outcomes.find((o) => o.step.operation === s.operation);
        return (
          <div key={s.operation} className="lp-node-wrap">
            {(i > 0 || s.operation === "draft") && (
              <div className="lp-arrow">
                <ArrowDown size={15} />
              </div>
            )}
            <button
              className="lp-card"
              data-operation={s.operation}
              aria-pressed={selected === s}
              onClick={() => inspect(s.operation)}
            >
              <span className="lp-glyph">
                <meta.icon />
              </span>
              <span className="lp-card-content">
                <small>
                  {String(i + 1).padStart(2, "0")} · {meta.label}
                </small>
                <b>{s.name}</b>
                <span>
                  {item && item.status !== "ready" ? item.note : actionLine(s)}
                </span>
              </span>
              <span className="lp-state">
                {item ? (
                  item.status === "ready" ? (
                    <Check aria-label="Example passes" />
                  ) : (
                    <CirclePause aria-label="Stopped here" />
                  )
                ) : (
                  <span>—</span>
                )}
              </span>
            </button>
            {canAdd && i === contactIndex && (
              <>
                <div className="lp-arrow">
                  <ArrowDown size={15} />
                </div>
                <button className="lp-add" onClick={insert}>
                  <Plus />
                  Add step
                </button>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

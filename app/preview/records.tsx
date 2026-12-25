import { ArrowRight, Check, Files, Users } from "lucide-react";
import { useState } from "react";
import type { Store } from "./contract";

export function Records({
  store,
  loops,
}: {
  store: Store;
  loops: (op: "save" | "draft" | "find", eventId?: string) => void;
}) {
  const [personId, pick] = useState("");
  const person =
    store.people.find((x) => x.recordId === personId) ?? store.people[0];
  const draft = store.drafts.find((x) => x.recordId === person?.recordId);
  return (
    <div className="lp-records">
      <section>
        <h1 className="line">
          <Users size={19} />
          People <span className="count">{store.people.length}</span>
        </h1>
        <p>Saved from fictional examples in this browser.</p>
        {store.people.map((p) => (
          <button
            key={p.recordId}
            onClick={() => pick(p.recordId)}
            aria-pressed={person === p}
          >
            <span className="lp-avatar">{p.person[0]}</span>
            <div>
              <b>{p.person}</b>
              <span>{p.company}</span>
            </div>
            <small className="push">
              {store.drafts.some((d) => d.recordId === p.recordId)
                ? "For review"
                : "Saved"}
            </small>
          </button>
        ))}
      </section>
      <article>
        {!person ? (
          <>
            <Users size={28} />
            <h2>Save a contact from your first loop</h2>
            <p>
              Choose Add step, select Save to People and simulate the sample
              accounts.
            </p>
            <button onClick={() => loops("find")}>
              Open contact loop <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <div className="line">
              <span className="lp-avatar">{person.person[0]}</span>
              <div>
                <h2>{person.person}</h2>
                {person.title} · {person.company}
              </div>
            </div>
            <h4>Why this person?</h4>
            <p>
              The sample directory links this contact to {person.team}. The team
              has a {person.role.toLowerCase()} opening in {person.location}.
            </p>
            <div className="line lp-sources">
              {person.sources.map((s) => (
                <span key={s}>
                  <Check size={13} />
                  {s}
                </span>
              ))}
            </div>
            <h4>Current contact loop</h4>
            <button
              onClick={() =>
                loops(
                  store.plan.steps.some((x) => x.operation === "save")
                    ? "save"
                    : "find",
                  person.eventId,
                )
              }
            >
              Find hiring contacts <ArrowRight />
            </button>
            <h4 className="line">
              <Files size={16} />
              Draft for review
            </h4>
            {draft ? (
              <div className="lp-letter">
                <b>About your {draft.role.toLowerCase()} opening</b>
                <p>{draft.body}</p>
                <small>Sample draft · Nothing sent</small>
              </div>
            ) : (
              <p>No draft yet. Open the next loop and simulate saved people.</p>
            )}
            <button onClick={() => loops("draft", person.eventId)}>
              Open draft loop <ArrowRight />
            </button>
          </>
        )}
      </article>
    </div>
  );
}

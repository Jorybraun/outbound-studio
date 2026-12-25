import { useState, useEffect } from "react";
import {
  ArrowDown,
  Check,
  Trash2,
  ShieldCheck,
  ClipboardCheck,
  ArrowUpRight,
} from "lucide-react";
import {
  type Specialist,
  type Graph,
  toolIds,
  toolLabels,
  specialistSchema,
  evidenceKeys,
} from "./contract";
const notes = {
  role_source: "Opening and dated posting reference",
  team_owner: "Hiring owner and dated reference",
  company_profile: "Company name and market segment",
};
export function AgentForm({
  value,
  mark,
  agents,
  after,
  save,
  cancel,
  remove,
}: {
  value: Specialist;
  mark: (dirty: boolean) => void;
  agents: Specialist[];
  after: string;
  save: (agent: Specialist, after: string) => void;
  cancel: () => void;
  remove?: () => void;
}) {
  const [draft, set] = useState(value),
    [parent, connect] = useState(after);
  const others = agents.filter((a) => a.id !== value.id);
  const before = others.find((a) => a.id === parent);
  const next = others[others.findIndex((a) => a.id === parent) + 1];
  const [confirm, ask] = useState(false);
  const valid = specialistSchema.safeParse(draft);
  const duplicate = others.some(
    (a) => a.output.toLowerCase() === draft.output.trim().toLowerCase(),
  );
  const changed =
    JSON.stringify(value) !== JSON.stringify(draft) || parent !== after;
  useEffect(() => {
    mark(changed);
  }, [mark, changed]);
  return (
    <form
      className="ac-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid.success && !duplicate) save(valid.data, parent);
      }}
    >
      <div className="ac-fields">
        <div className="line">
          <small>{remove ? "Agent settings" : "New agent"}</small>
          {remove && (
            <button
              type="button"
              className="quiet push"
              title="Remove agent"
              aria-label="Remove agent"
              onClick={() => ask(!confirm)}
            >
              <Trash2 />
            </button>
          )}
        </div>
        {confirm && (
          <div className="ac-confirm">
            Remove this agent and reconnect its neighbors?
            <button type="button" onClick={remove}>
              Confirm removal
            </button>
          </div>
        )}
        <label>
          Agent name
          <input
            value={draft.name}
            autoFocus={!remove}
            maxLength={52}
            placeholder="e.g. Check customer fit"
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
        </label>
        <label>
          Purpose
          <textarea
            aria-label="Purpose"
            rows={4}
            maxLength={1800}
            placeholder="What should this agent decide or produce?"
            value={draft.purpose}
            onChange={(e) => set({ ...draft, purpose: e.target.value })}
          />
        </label>
        <label>
          Model
          <input
            list="ac-model"
            placeholder="provider/model"
            value={draft.model}
            onChange={(e) => set({ ...draft, model: e.target.value })}
          />
        </label>
        <datalist id="ac-model">
          <option value="workspace/default" />
        </datalist>
        <p>
          Use the workspace model or enter a provider/model ID. Saving makes no
          model call.
        </p>
        <h4>Tools</h4>
        {toolIds.map((id) => (
          <label className="ac-permission" key={id}>
            <input
              type="checkbox"
              aria-label={toolLabels[id]}
              checked={draft.tools.includes(id)}
              onChange={(e) =>
                set({
                  ...draft,
                  tools: e.target.checked
                    ? [...draft.tools, id]
                    : draft.tools.filter((t) => t !== id),
                })
              }
            />
            <span>
              {toolLabels[id]}
              <small>{notes[id]}</small>
            </span>
          </label>
        ))}
        <h4>Handoff</h4>
        <label>
          Receives from
          <select value={parent} onChange={(e) => connect(e.target.value)}>
            <option value="ingest_gate">Check eligibility · Company</option>
            {others.map((a) => (
              <option value={a.id} key={a.id}>
                {a.name} · {a.output}
              </option>
            ))}
          </select>
        </label>
        <div className="ac-route">
          <ArrowDown size={13} /> {before?.output ?? "Eligible company"} to{" "}
          {draft.name || "new agent"}
        </div>
        <label>
          Output name
          <input
            maxLength={40}
            placeholder="e.g. Fit summary"
            value={draft.output}
            onChange={(e) => set({ ...draft, output: e.target.value })}
          />
        </label>
        <div className="ac-route">
          <ArrowUpRight size={14} /> {draft.output || "Result"} to{" "}
          {next?.name ?? "Prepare draft"}
        </div>
        {duplicate && (
          <p role="alert">Another step already uses this output name.</p>
        )}
        {!valid.success &&
          draft.model &&
          !draft.model.match(/^[\w.-]+\/[\w.-]+$/) && (
            <p role="alert">Enter a model ID in provider/model format.</p>
          )}
      </div>
      <div className="ac-save line">
        <button type="button" className="quiet" onClick={cancel}>
          {remove ? "Discard" : "Cancel"}
        </button>
        <button
          className="primary push"
          disabled={!valid.success || duplicate || !changed}
        >
          <Check />
          {remove ? "Save agent" : "Create agent"}
        </button>
      </div>
    </form>
  );
}
type Draft = Extract<Graph["nodes"][number], { kind: "draft" }>;
export function FixedStep({
  id,
  mark,
  note,
  save,
  from,
}: {
  id: string;
  mark: (dirty: boolean) => void;
  note: Draft;
  save: (n: Draft) => void;
  from: string;
}) {
  const [d, set] = useState(note);
  const changed = JSON.stringify(d) !== JSON.stringify(note);
  useEffect(() => {
    mark(changed);
  }, [changed, mark]);
  if (id === "note")
    return (
      <section className="ac-fields">
        <small>Draft only</small>
        <h2>Prepare draft</h2>
        <p>
          The reviewer gets {from} alongside the proposed copy. Each template is
          filled from the eligible company’s record.
        </p>
        <label>
          Subject
          <input
            value={d.subject}
            maxLength={180}
            onChange={(e) => set({ ...d, subject: e.target.value })}
          />
        </label>
        <label>
          Message
          <textarea
            value={d.body}
            rows={9}
            maxLength={700}
            onChange={(e) => set({ ...d, body: e.target.value })}
          />
        </label>
        <p>Use {"{{company}}, {{opening}} and {{owner}}"}.</p>
        <button className="quiet" onClick={() => set(note)}>
          Discard
        </button>
        <button className="primary" disabled={!changed} onClick={() => save(d)}>
          Save template
        </button>
      </section>
    );
  if (id === "review")
    return (
      <section className="ac-fields">
        <ClipboardCheck />
        <h2>Review by hand</h2>
        <p>
          Check the evidence, agent notes, owner and exact draft. This is the
          last step. There is no delivery tool.
        </p>
      </section>
    );
  return (
    <section className="ac-fields">
      <ShieldCheck />
      <h2>Check eligibility</h2>
      <p>
        All required checks must clear before an agent can see the company. The
        first failed check stops the flow.
      </p>
      <h4>Stop reasons</h4>
      {evidenceKeys.map((r) => (
        <p key={r.id}>{r.reason}</p>
      ))}
    </section>
  );
}

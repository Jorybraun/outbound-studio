import { useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  FileCheck2,
  LockKeyhole,
  Mail,
  Plus,
  ShieldCheck,
  Square,
  X,
} from "lucide-react";
import { ToolCallCard } from "./ui/tool-call-card";
import {
  Directory,
  icons,
  json,
  Packet,
  pretty,
  RecordEvent,
  stats,
  Step,
} from "./types";

type Props = {
  node: Step;
  directory: Directory;
  tab: string;
  onTab: (s: string) => void;
  close: () => void;
  edit: (n: Step) => void;
  save: () => void;
  dirty: boolean;
  locked: boolean;
  events: RecordEvent[];
  company: string;
  now: number;
  review?: RecordEvent;
  draft?: Packet;
  setDraft: (p: Packet) => void;
  action: (s: string, packet?: Packet) => void;
  busy: boolean;
  revision: number;
  versions: () => void;
  replay: boolean;
};
function Schema({
  value,
  update,
}: {
  value: object;
  update: (o: object) => void;
}) {
  const [text, set] = useState(json(value)),
    [invalid, flag] = useState(false);
  return (
    <>
      <textarea
        aria-label="JSON schema"
        rows={6}
        value={text}
        onChange={(e) => {
          set(e.target.value);
          try {
            const val = JSON.parse(e.target.value);
            if (!val || Array.isArray(val) || typeof val !== "object")
              throw Error();
            update(val);
            flag(false);
          } catch {
            flag(true);
          }
        }}
      />
      {invalid && (
        <p role="alert">
          Invalid JSON. Only the last valid schema can be saved.
        </p>
      )}
    </>
  );
}
function Config(p: Props) {
  const n = p.node;
  const required = p.directory.locked[n.op];
  const set = (v: Partial<Step>) => p.edit({ ...n, ...v });
  const fixed = ["signal", "review", "send"].includes(n.op);
  return (
    <>
      <fieldset disabled={p.locked} className="scroll">
        {n.op === "note" && (
          <div className="rule">
            <label>
              Step name
              <input
                maxLength={55}
                value={n.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
            <label>
              Run this step
              <select
                value={n.when}
                onChange={(e) => set({ when: e.target.value })}
              >
                <option value="always">Always</option>
                <option value="missing_roles">
                  When role evidence is missing
                </option>
                <option value="has_roles">When roles were found</option>
                <option value="linkedin_only">
                  For LinkedIn-only accounts
                </option>
              </select>
            </label>
          </div>
        )}
        <div className="pair">
          <label>
            Node kind
            <select
              value={n.kind}
              disabled={fixed}
              onChange={(e) => set({ kind: e.target.value })}
            >
              <option value="function">Function</option>
              <option value="agent">Agent</option>
              {(n.op === "note" || n.op === "review") && (
                <option value="human_gate">Human gate</option>
              )}
            </select>
          </label>
          <label>
            Model
            <select
              value={n.model}
              disabled={n.kind !== "agent"}
              onChange={(e) => set({ model: e.target.value })}
            >
              {n.kind !== "agent" ? (
                <option value={n.model}>Deterministic</option>
              ) : (
                p.directory.models.map((m) => <option key={m}>{m}</option>)
              )}
            </select>
          </label>
        </div>
        <div className="line sectiontitle">
          <label htmlFor="systemPrompt">System prompt</label>
          <button
            className="quiet micro push"
            onClick={p.versions}
            title="View saved versions"
          >
            v{n.prompt_ver} <ChevronDown size={13} />
          </button>
        </div>
        <textarea
          id="systemPrompt"
          className="prompt"
          spellCheck="false"
          rows={10}
          value={n.prompt}
          onChange={(e) => set({ prompt: e.target.value })}
        />
        <p>
          {n.op === "draft" && n.model.endsWith("template")
            ? "Template mode uses the three Markdown sections. You can insert {{first}} and {{company}}."
            : fixed
              ? "Safety checks always run. This text documents the step."
              : n.model.endsWith("template")
                ? "Local template · No language model calls."
                : "Runs on this Mac. The selected model must be available locally."}
        </p>
        <div className="sectiontitle line">
          Allowed tools{" "}
          <span className="micro push">{n.tools.length} enabled</span>
        </div>
        <div className="line choices">
          {p.directory.tools[n.op].map((t) => {
            const yes = n.tools.includes(t),
              locked = required.includes(t);
            return (
              <button
                key={t}
                className="toolchoice"
                aria-pressed={yes}
                disabled={locked}
                onClick={() =>
                  set({
                    tools: yes
                      ? n.tools.filter((x) => x !== t)
                      : [...n.tools, t],
                  })
                }
              >
                {locked ? <LockKeyhole /> : yes ? <Check /> : <Plus />}
                {t}
              </button>
            );
          })}
        </div>
        <details className="configblock">
          <summary>
            Input &amp; output schemas <ChevronDown />
          </summary>
          <label>
            Input
            <Schema
              value={n.input_schema}
              update={(input_schema) => set({ input_schema })}
            />
          </label>
          <label>
            Output
            <Schema
              value={n.output_schema}
              update={(output_schema) => set({ output_schema })}
            />
          </label>
        </details>
        <details className="configblock">
          <summary>
            Retries &amp; budget <ChevronDown />
          </summary>
          <div className="pair">
            <label>
              Max attempts
              <input
                type="number"
                min={1}
                max={3}
                value={n.attempts}
                onChange={(e) => set({ attempts: +e.target.value })}
              />
            </label>
            <label>
              USD limit
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={n.budget_usd}
                onChange={(e) => set({ budget_usd: +e.target.value })}
              />
            </label>
          </div>
          <p>All local operations cost $0. Paid operations are disabled.</p>
        </details>
      </fieldset>
      <footer className="line">
        <span className="micro">
          {p.locked
            ? "Pinned run · v" + p.revision
            : p.dirty
              ? "Unsaved changes"
              : "Saved locally"}
        </span>
        <button
          className="primary push"
          disabled={p.locked || !p.dirty || p.busy}
          onClick={p.save}
        >
          Save changes
        </button>
      </footer>
    </>
  );
}
function Review({
  review,
  action,
  busy,
  company,
  draft,
  setDraft: set,
}: Props) {
  if (!review) return null;
  return (
    <div className="review">
      <strong className="line">
        <ShieldCheck />
        Review for {company}
      </strong>
      {review.owner && (
        <p className="reviewowner">
          {review.owner.person} · {review.channels?.email || "LinkedIn only"}
          {review.channels?.linkedin && (
            <>
              <br />
              {review.channels.linkedin}
            </>
          )}
        </p>
      )}
      {draft ? (
        <>
          {review.issues?.map((h, i) => (
            <p key={i}>
              {h.field} · {h.note}
            </p>
          ))}
          <label>
            Subject
            <input
              value={draft.subject}
              onChange={(e) => set({ ...draft, subject: e.target.value })}
            />
          </label>
          {review.channels?.email && (
            <label>
              Email
              <textarea
                rows={8}
                value={draft.email}
                onChange={(e) => set({ ...draft, email: e.target.value })}
              />
            </label>
          )}
          {review.channels?.linkedin && (
            <label>
              LinkedIn DM
              <textarea
                rows={4}
                value={draft.dm}
                onChange={(e) => set({ ...draft, dm: e.target.value })}
              />
            </label>
          )}
          <p>Approval releases only this edited draft. Nothing is sent.</p>
        </>
      ) : (
        <>
          <p>{review.instruction}</p>
          <pre>{json(review.evidence)}</pre>
        </>
      )}
      <div className="line">
        <button disabled={busy} onClick={() => action("stop")}>
          <Square />
          Stop
        </button>
        <button
          disabled={busy}
          className="primary push"
          onClick={() => action("approve", draft)}
        >
          <Check />
          {draft ? "Approve draft" : "Approve step"}
        </button>
      </div>
    </div>
  );
}
function Output({ event, replay }: { event: RecordEvent; replay: boolean }) {
  const [copied, set] = useState("");
  const draft = event.patch?.draft,
    recipient = event.patch?.recipient;
  if (!draft) return null;
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      set(what);
    } catch {
      set("failed");
    }
  }
  return (
    <div className="review">
      <strong className="line">
        <FileCheck2 />
        Approved draft
      </strong>
      <p>
        {replay
          ? "Historical copy · Read only"
          : "Saved locally · Nothing sent"}
      </p>
      {recipient && (
        <>
          <h4>{draft.subject}</h4>
          <div className="body">{draft.email}</div>
          {!replay && (
            <div className="line choices">
              {recipient && (
                <a
                  className="button"
                  href={
                    "mailto:" +
                    encodeURIComponent(recipient) +
                    "?subject=" +
                    encodeURIComponent(draft.subject) +
                    "&body=" +
                    encodeURIComponent(draft.email)
                  }
                >
                  <Mail />
                  Open draft
                </a>
              )}
              <button onClick={() => copy(draft.email, "email")}>
                <Copy />
                {copied === "email" ? "Copied" : "Copy email"}
              </button>
            </div>
          )}
        </>
      )}
      {event.patch?.linkedin && (
        <>
          <h4>LinkedIn DM</h4>
          <div className="body">{draft.dm}</div>
        </>
      )}
      {!replay && event.patch?.linkedin && (
        <button onClick={() => copy(draft.dm, "dm")}>
          <Copy />
          {copied === "dm" ? "Copied" : "Copy DM"}
        </button>
      )}
      {copied === "failed" && (
        <p>Clipboard unavailable. Select the text to copy.</p>
      )}
    </div>
  );
}

function Trace(p: Props) {
  const events = p.events;
  const patch = events.findLast((e) => e.type === "state");
  const text = events.map((e) => e.chunk || "").join("");
  const calls = events.filter((e) => e.type === "tool_start");
  const last = events.at(-1);
  const summary = stats(events, p.now);
  return (
    <section className="scroll trace">
      {p.review && <Review key={p.review.seq} {...p} />}
      {patch?.patch?.draft && <Output event={patch} replay={p.replay} />}
      {last?.message && <div className="notice">{last.message}</div>}
      <div className="line metric">
        <i className={summary.status} />
        {pretty(summary.status)}
        <span className="push">
          {summary.elapsed} · {summary.tokens} tokens · $0
        </span>
      </div>
      {p.replay && last?.type === "approval" && (
        <>
          <h4>Approval checkpoint</h4>
          <pre>{json(last.packet || last.evidence)}</pre>
        </>
      )}
      {text && (
        <>
          <h4>
            {events.some((e) => e.type === "token")
              ? "Model stream"
              : "Template stream"}
          </h4>
          <pre>{text}</pre>
        </>
      )}
      {!!calls.length && <h4>Tool calls</h4>}
      {calls.map((start) => {
        const end = events.find(
          (e) =>
            e.seq > start.seq &&
            e.tool === start.tool &&
            ["tool_end", "tool_error"].includes(e.type),
        );
        const stopped =
          !!last && ["dlq", "stopped"].includes(last.status || "");
        return (
          <ToolCallCard
            key={start.seq}
            name={start.tool!}
            args={start.args}
            result={end?.result}
            status={
              end?.type === "tool_end"
                ? "success"
                : end || stopped
                  ? "error"
                  : "running"
            }
            error={end?.message || last?.message}
            startedAt={start.ts}
            duration={end ? end.ts - start.ts : undefined}
          />
        );
      })}
      {patch && (
        <>
          <h4>SQLite state diff</h4>
          <pre>{json({ "+ payload": patch.patch })}</pre>
        </>
      )}
      {!events.length && (
        <p>
          Run a lead or step through the workflow to see tool inputs, results
          and state changes here.
        </p>
      )}
    </section>
  );
}
export function Drawer(p: Props) {
  const Icon = icons[p.node.op];
  return (
    <aside>
      <header className="line">
        <div className="iconbox">
          <Icon />
        </div>
        <div>
          <strong>{p.node.name}</strong>
          <div className="micro">{p.node.id}</div>
        </div>
        <button
          className="push quiet"
          onClick={p.close}
          title="Close inspector"
        >
          <X />
        </button>
      </header>
      <div className="line tabs">
        {["Config", "Live trace"].map((t) => (
          <button key={t} aria-pressed={t === p.tab} onClick={() => p.onTab(t)}>
            {t}
            {t === "Live trace" && p.events.length > 0 && (
              <span className="count">{p.events.length}</span>
            )}
          </button>
        ))}
      </div>
      {p.tab === "Config" ? <Config {...p} /> : <Trace {...p} />}
    </aside>
  );
}

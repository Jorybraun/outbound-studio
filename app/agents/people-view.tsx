import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, Upload, Users, X } from "lucide-react";
import { downloadJSON } from "./mission-export";
import {
  roleSheetSchema,
  roleDecisionsSchema,
  validQuote,
  type RoleSheet,
  type RoleDecision,
} from "./people";
import sample from "./example-people.json";

const example = roleSheetSchema.parse(sample);
type Item = RoleSheet["items"][number];
const date = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }) + " UTC";
const discard = () =>
  window.confirm(
    "Discard your unsaved People decisions or passage edits? Download decisions first to keep them.",
  );
const trusted = () =>
  window.top === window &&
  window.isSecureContext &&
  ["http:", "https:"].includes(location.protocol) &&
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

function Match({
  item,
  quote,
  edit,
  decide,
  choice,
  expired,
}: {
  item: Item;
  quote: string;
  edit: (text: string) => void;
  decide: (decision?: RoleDecision) => void;
  choice?: RoleDecision;
  expired: boolean;
}) {
  const [verified, verify] = useState(false);
  const [hint, setHint] = useState("");
  const posting = useRef<HTMLTextAreaElement>(null);
  const valid = validQuote(item.description, quote);
  function change(text: string) {
    verify(false);
    setHint("");
    edit(text);
  }
  function useSelection() {
    const field = posting.current!;
    if (field.selectionStart === field.selectionEnd) {
      setHint("Select a passage in the posting first.");
      return;
    }
    change(field.value.slice(field.selectionStart, field.selectionEnd));
  }
  return (
    <section className="pe-match" aria-label="Hiring evidence">
      <div className="pe-company">
        {item.company} · {item.location}
      </div>
      <h2>{item.title}</h2>
      <dl className="pe-facts">
        <div>
          <dt>Hiring owner</dt>
          <dd>{item.owner}</dd>
        </div>
        <div>
          <dt>Team</dt>
          <dd>{item.team}</dd>
        </div>
        <div>
          <dt>Permitted route</dt>
          <dd>{item.channel === "email" ? "Email" : "LinkedIn"}</dd>
        </div>
      </dl>
      <h3>Supporting sources</h3>
      {item.proof.map((proof, i) => (
        <details className="pe-source" key={i}>
          <summary>
            <span>{proof.publisher}</span>
            <small>{date(proof.at)}</small>
            <ChevronDown />
          </summary>
          <p>{proof.source}</p>
        </details>
      ))}
      <details className="pe-source">
        <summary>
          <span>Route permission</span>
          <small>{date(item.route.at)}</small>
          <ChevronDown />
        </summary>
        <p>{item.route.source}</p>
      </details>
      <details className="pe-posting">
        <summary>
          Read the full posting <ChevronDown />
        </summary>
        <p>{item.postingUrl}</p>
        <textarea
          ref={posting}
          readOnly
          aria-label="Posting description"
          value={item.description}
          spellCheck={false}
        />
        {!choice && <button onClick={useSelection}>Use selected text</button>}
        {hint && <p role="status">{hint}</p>}
      </details>
      {choice ? (
        <div className="pe-result">
          <b>
            {choice.decision === "approve"
              ? "Match approved"
              : "Match declined"}
          </b>
          {choice.quote && <p>{choice.quote}</p>}
          <button onClick={() => decide()}>Undo decision</button>
        </div>
      ) : (
        <>
          <label className="pe-quote">
            Supporting passage
            <textarea
              aria-label="Supporting passage"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!valid}
              value={quote}
              onChange={(e) => change(e.target.value)}
              placeholder="Paste a passage or select text from the posting."
            />
          </label>
          {valid ? (
            <p>
              {quote === item.suggestion
                ? "Suggested passage. Verify it against the posting."
                : "Exact match in the posting."}
            </p>
          ) : (
            <p className="pe-hint" role={quote ? "alert" : undefined}>
              Use 24–700 characters copied exactly from the posting.
            </p>
          )}
          <label className="pe-check">
            <input
              type="checkbox"
              checked={verified}
              disabled={!valid || expired}
              onChange={(e) => verify(e.target.checked)}
            />
            I verified that this passage shows production coding with customers.
            I checked the team, hiring owner and permitted route.
          </label>
          <div className="line pe-actions">
            <small>
              {expired ? "Expired" : "Valid until " + date(item.expires)}
            </small>
            <button
              className="push"
              disabled={expired}
              onClick={() => decide({ seal: item.seal, decision: "decline" })}
            >
              Decline
            </button>
            <button
              className="primary"
              disabled={expired || !valid || !verified}
              onClick={() =>
                decide({ seal: item.seal, decision: "approve", quote })
              }
            >
              Approve match
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function PeopleView({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const readId = useRef(0);
  const [sheet, setSheet] = useState<RoleSheet>(example);
  const [index, select] = useState(0);
  const [generation, refresh] = useState(0);
  const [choices, save] = useState(new Map<string, RoleDecision>());
  const [drafts, setDrafts] = useState(new Map<string, string>());
  const [downloaded, setDownloaded] = useState(false);
  const [error, warn] = useState("");
  const [now, tick] = useState(Date.now);
  const dirty = (!downloaded && choices.size > 0) || drafts.size > 0;
  const item = sheet.items[index];
  const local = sheet.mode === "local";
  const expired = (row: Item, time = now) =>
    local && Date.parse(row.expires) <= time;
  useEffect(() => {
    dialog.current?.showModal();
    const timer = window.setInterval(() => tick(Date.now()), 15000);
    return () => {
      ++readId.current;
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    dialog.current
      ?.querySelector('.pe-list [aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [index, generation]);
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => event.preventDefault();
    const navigate = (event: HashChangeEvent) => {
      if (location.hash !== "#people" && !discard()) {
        event.stopImmediatePropagation();
        history.replaceState(null, "", "#people");
      }
    };
    window.addEventListener("beforeunload", protect);
    window.addEventListener("hashchange", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", protect);
      window.removeEventListener("hashchange", navigate, true);
    };
  }, [dirty]);
  function leave() {
    if (!dirty || discard()) close();
  }
  function replace(next: RoleSheet) {
    if (dirty && !discard()) return;
    ++readId.current;
    setSheet(next);
    refresh((v) => v + 1);
    tick(Date.now());
    select(0);
    save(new Map());
    setDrafts(new Map());
    setDownloaded(false);
    warn("");
  }
  async function read(file?: File) {
    if (!file || !trusted()) return;
    const id = ++readId.current;
    try {
      if (file.size > 20 * 1024 * 1024) throw Error();
      const next = roleSheetSchema.parse(JSON.parse(await file.text()));
      if (id !== readId.current) return;
      if (
        next.mode === "local" &&
        (Date.parse(next.asOf) > Date.now() + 30000 ||
          next.items.every((r) => Date.parse(r.expires) <= Date.now()))
      ) {
        warn(
          "This sheet is expired or dated in the future. Run review-roles again. The queue is unchanged.",
        );
        return;
      }
      // Recompute from the parsed fields in schema order. The local operator
      // independently rebuilds the same offer before accepting a decision.
      for (const { seal, ...fields } of next.items) {
        const bytes = new TextEncoder().encode(
          JSON.stringify([next.mission, fields]),
        );
        const hash = new Uint8Array(
          await crypto.subtle.digest("SHA-256", bytes),
        );
        if (id !== readId.current) return;
        if (
          Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") !==
          seal
        ) {
          warn(
            "The hiring evidence changed. Export a fresh sheet. The queue is unchanged.",
          );
          return;
        }
      }
      replace(next);
    } catch {
      if (id === readId.current)
        warn(
          "Choose a valid People review sheet up to 20 MiB. The queue is unchanged.",
        );
    }
  }
  function edit(text: string) {
    ++readId.current;
    const next = new Map(drafts);
    if (text === (item.suggestion ?? "")) next.delete(item.seal);
    else next.set(item.seal, text);
    setDrafts(next);
  }
  function decide(choice?: RoleDecision) {
    ++readId.current;
    if (choice && expired(item, Date.now())) {
      tick(Date.now());
      return;
    }
    const next = new Map(choices);
    if (choice) next.set(item.seal, choice);
    else next.delete(item.seal);
    save(next);
    const pending = new Map(drafts);
    pending.delete(item.seal);
    setDrafts(pending);
    setDownloaded(false);
    warn("");
    if (choice) {
      const open = (r: Item) => !next.has(r.seal) && !expired(r);
      const after = sheet.items.findIndex((r, i) => i > index && open(r));
      const target = after < 0 ? sheet.items.findIndex(open) : after;
      if (target >= 0) select(target);
    }
  }
  function download() {
    const items = [...choices.values()];
    for (const row of sheet.items) {
      const choice = choices.get(row.seal);
      if (
        choice &&
        (expired(row, Date.now()) ||
          (choice.decision === "approve" &&
            !validQuote(row.description, choice.quote ?? "")))
      ) {
        select(sheet.items.indexOf(row));
        warn(
          "This decision is stale. Undo it and refresh the sheet before reviewing it again.",
        );
        return;
      }
    }
    const parsed = roleDecisionsSchema.safeParse({
      format: "studio.role-decisions/v1",
      mode: sheet.mode,
      mission: sheet.mission,
      items,
    });
    if (!parsed.success) {
      warn("Review the decisions before downloading.");
      return;
    }
    downloadJSON("people-decisions.json", parsed.data);
    setDownloaded(true);
    warn("");
  }
  const progress = choices.size + " of " + sheet.items.length + " decided";
  return (
    <dialog
      ref={dialog}
      aria-label="People"
      className="pe"
      translate="no"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <header className="line">
        <Users size={17} />
        <strong>People</strong>
        <span className="pe-badge">
          {local ? "Private sheet" : "Fictional example"}
        </span>
        <div className="line push">
          {trusted() && (
            <label className="button pe-upload">
              <Upload />
              Open sheet
              <input
                aria-label="Open People sheet"
                type="file"
                accept=".json"
                onChange={(e) => {
                  void read(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          <button className="quiet" aria-label="Close People" onClick={leave}>
            <X />
          </button>
        </div>
      </header>
      <div className="pe-body">
        <nav aria-label="Review queue">
          <h3>{progress}</h3>
          <small>Sheet from {date(sheet.asOf)}</small>
          <select
            aria-label="Choose a role"
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            {sheet.items.map((r, i) => (
              <option key={r.seal} value={i}>
                {i + 1}. {r.company} · {r.title} ·{" "}
                {choices.get(r.seal)?.decision ?? "Pending"}
              </option>
            ))}
          </select>
          <div className="pe-list">
            {sheet.items.map((r, i) => {
              const choice = choices.get(r.seal);
              return (
                <button
                  className="quiet"
                  key={r.seal}
                  aria-pressed={index === i}
                  onClick={() => select(i)}
                >
                  <b>{r.company}</b>
                  <span>{r.title}</span>
                  <small>
                    {expired(r)
                      ? "Expired"
                      : choice
                        ? choice.decision === "approve"
                          ? "Approved"
                          : "Declined"
                        : drafts.has(r.seal)
                          ? "Edited"
                          : "Pending"}
                  </small>
                </button>
              );
            })}
          </div>
          {sheet !== example && (
            <button className="quiet" onClick={() => replace(example)}>
              Show example
            </button>
          )}
        </nav>
        <Match
          key={generation + "-" + item.seal + "-" + !!choices.get(item.seal)}
          item={item}
          expired={expired(item)}
          decide={decide}
          choice={choices.get(item.seal)}
          quote={drafts.get(item.seal) ?? item.suggestion ?? ""}
          edit={edit}
        />
      </div>
      <footer>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          expired(item) && (
            <p role="alert">
              Evidence expired. Refresh with review-roles before deciding.
            </p>
          )
        )}
        <div className="line">
          <div>
            <b role="status">
              {downloaded
                ? "Decisions downloaded"
                : "Review only · Nothing sent"}
            </b>
            <p>
              {downloaded ? (
                local ? (
                  <code>apply-roles mission.json people-decisions.json</code>
                ) : (
                  "Example only. These decisions cannot be applied to a mission."
                )
              ) : local ? (
                "Download choices before closing. Drafts still need approval."
              ) : !trusted() ? (
                "Use Studio on localhost to open a private sheet."
              ) : (
                <>
                  Open a sheet from <code>review-roles mission.json</code>.
                  Drafts still need approval.
                </>
              )}
            </p>
          </div>
          <button className="push" disabled={!choices.size} onClick={download}>
            <Download />
            Download decisions
          </button>
        </div>
      </footer>
    </dialog>
  );
}

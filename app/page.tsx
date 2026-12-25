"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AgrexEvent, useAgrexReplay } from "@ppazosp/agrex";
import {
  Activity,
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ChevronRight,
  Code2,
  History,
  Layers3,
  LockKeyhole,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  StepForward,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import {
  api,
  Directory,
  json,
  Packet,
  pretty,
  RecordEvent,
  Session,
  Snapshot,
  Step,
  System,
  terminal,
  clock,
} from "./types";
import { Drawer } from "./drawer";
import { Graph } from "./graph";

type Modal =
  | "workspace"
  | "lead"
  | "history"
  | "generate"
  | "json"
  | "versions"
  | "";
const boundaries = (events: AgrexEvent[]) =>
  events.flatMap((e, i) =>
    ["state", "approval", "stop", "error", "complete"].includes(e.type)
      ? [i + 1]
      : [],
  );
export default function Studio() {
  const [directory, setDirectory] = useState<Directory>();
  const [spec, setSpec] = useState<System>();
  const [pin, setPin] = useState<System>();
  const [lead, choose] = useState("");
  const [selected, select] = useState("draft_copy"),
    [tab, setTab] = useState("Config");
  const [open, show] = useState(true),
    [dark, setDark] = useState(false);
  const [dirty, mark] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const [modal, dialog] = useState<Modal>(""),
    [query, search] = useState(""),
    [generator, setGenerator] = useState("Pilot template");
  const [rid, track] = useState(""),
    [status, setStatus] = useState("idle");
  const [history, log] = useState<Session[]>([]),
    [waterfall, expand] = useState(false);
  const [tick, time] = useState(Date.now),
    [following, follow] = useState(true);
  const [editing, editDraft] = useState<{ seq: number; packet: Packet }>();
  const stream = useRef<EventSource | null>(null);
  const replay = useAgrexReplay({
    stepBoundaries: boundaries,
    maxPlaybackGapMs: 600,
  });
  const all = replay.events as RecordEvent[];
  const events = useMemo(
    () => all.slice(0, replay.cursor),
    [all, replay.cursor],
  );
  const historical =
    replay.mode === "replay" || replay.cursor !== all.length || replay.playing;
  const active = !!rid && !terminal(status);
  const working = active && ["queued", "running"].includes(status);
  const waiting = status === "waiting_approval" && !historical;
  const shown = pin || spec;
  const node = shown?.nodes.find((n) => n.id === selected) ?? shown?.nodes[0];
  const owner = directory?.leads.find((l) => l.company === lead);
  const last = events.at(-1);
  const now = working && !historical ? tick : last?.ts || tick;

  function attempt(fn: () => Promise<unknown>) {
    if (busy) return;
    wait(true);
    warn("");
    fn()
      .catch((e) => warn(e.message))
      .finally(() => wait(false));
  }
  function reset() {
    stream.current?.close();
    replay.reset();
    track("");
    setPin(undefined);
    setStatus("idle");
    follow(true);
    setTab("Config");
    expand(false);
    warn("");
  }
  function popup(name: Modal) {
    search(name === "json" ? json(shown) : "");
    dialog(name);
    warn("");
  }
  function focus(id: string, trace: boolean) {
    select(id);
    show(true);
    if (trace) setTab("Live trace");
  }
  function receive(e: RecordEvent) {
    replay.appendLive(e);
    if (e.status) setStatus(e.status);
    if (
      e.type === "approval" ||
      e.type === "complete" ||
      e.type === "stop" ||
      e.status === "dlq" ||
      e.type === "pause"
    ) {
      focus(e.node, true);
      follow(true);
    }
    if (e.status && terminal(e.status)) stream.current?.close();
  }
  function connect(id: string, sid: string) {
    stream.current?.close();
    replay.reset();
    replay.setMode("live");
    track(id);
    setStatus("queued");
    setTab("Live trace");
    follow(true);
    time(Date.now());
    const source = new EventSource("/systems/" + sid + "/stream?run_id=" + id);
    stream.current = source;
    source.onmessage = (msg) => {
      if (stream.current === source) receive(JSON.parse(msg.data));
    };
    source.onerror = () => {
      if (stream.current === source)
        warn("Trace interrupted. Reconnecting to the local runtime…");
    };
    source.onopen = () => warn("");
  }
  async function openRun(id: string) {
    const s = await api<Snapshot>("/runs/" + id);
    reset();
    choose(s.company);
    setPin(s.spec);
    dialog("");
    if (!terminal(s.status)) {
      connect(id, s.spec.workspace_id);
      return;
    }
    track(id);
    setStatus(s.status);
    await replay.load(s.events);
    focus(s.events.at(-1)!.node, true);
  }
  async function load(sid: string, initial = false) {
    const current = await api<System>("/systems/" + sid);
    reset();
    setSpec(current);
    mark(false);
    select("draft_copy");
    dialog("");
    localStorage.setItem("studio-system", sid);
    const runs = await api<Session[]>("/systems/" + sid + "/runs");
    log(runs);
    const activeRun = runs.find(
      (r) =>
        !terminal(r.status) &&
        (!location.hash ||
          r.company === decodeURIComponent(location.hash.slice(1))),
    );
    if (initial && activeRun) await openRun(activeRun.id);
  }
  useEffect(() => {
    setDark(localStorage.getItem("studio-theme") === "dark");
    show(window.innerWidth > 900);
    attempt(async () => {
      const directory = await api<Directory>("/systems");
      setDirectory(directory);
      const target = decodeURIComponent(location.hash.slice(1));
      choose(
        directory.leads.find((l) => l.company === target)?.company ||
          directory.leads[0]?.company ||
          "",
      );
      const id = localStorage.getItem("studio-system");
      await load(
        !location.hash && directory.systems.some((s) => s.workspace_id === id)
          ? id!
          : "pipey",
        true,
      );
    });
    return () => stream.current?.close();
  }, []);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => time(Date.now()), 120);
    return () => clearInterval(timer);
  }, [working]);
  useEffect(() => {
    if (following && last && last.type !== "queued") select(last.node);
  }, [last, following]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (modal) dialog("");
        else show(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [modal]);

  if (!spec || !directory || !shown || !node)
    return (
      <main className="loading">
        <div>
          {error || "Opening Outbound Studio…"}
          {error && (
            <p>
              <a
                className="button"
                href={
                  process.env.NODE_ENV === "development"
                    ? "/preview"
                    : "/preview.html"
                }
              >
                Open loop preview
              </a>
            </p>
          )}
        </div>
      </main>
    );
  const sid = spec.workspace_id;
  const endpoint = "/systems/" + sid;
  async function save(next = spec!) {
    const result = await api<System>(endpoint, next, "PUT");
    setSpec(result);
    mark(false);
    return result;
  }
  function edit(n: Step) {
    setSpec(
      (s) =>
        s && { ...s, nodes: s.nodes.map((old) => (n.id === old.id ? n : old)) },
    );
    mark(true);
  }
  function run(step = false) {
    attempt(async () => {
      const config = dirty ? await save() : spec!;
      const r = await api<{ id: string }>(endpoint + "/run", {
        company: lead,
        idempotency_key: crypto.randomUUID(),
        step,
        revision: config.revision,
      });
      reset();
      setPin(config);
      connect(r.id, sid);
      if (window.innerWidth > 900) show(true);
    });
  }
  function control(action: string, packet?: Packet) {
    attempt(async () => {
      await api("/runs/" + rid + "/" + action, {
        packet,
        node: last?.node,
        seq: last?.seq,
      });
      follow(true);
    });
  }
  function playback() {
    follow(true);
    setTab("Live trace");
    if (replay.playing) replay.pause();
    else replay.play();
  }
  const review =
    waiting && last?.node === node.id && last.type === "approval"
      ? last
      : undefined;
  const modalNames = {
    workspace: "Workspaces",
    lead: "Choose a lead",
    history: "Run history",
    generate: "Describe a workflow",
    json: "SystemSpec · JSON",
    versions: "Prompt history",
  };
  const runState = historical ? "Replay" : pretty(status);
  const canStart = !pin || pin.revision === spec.revision;
  const automatic = active && working;
  const completed = events.filter(
    (e) => e.type === "state" || e.type === "skip",
  ).length;
  const first = events[0]?.ts || 0;
  return (
    <main data-theme={dark ? "dark" : "light"}>
      <header className="line topbar">
        <div className="line brand">
          <span className="brandmark">
            <Layers3 />
          </span>
          <span>Outbound Studio</span>
        </div>
        <span className="slash">/</span>
        <button
          className="quiet workspace"
          disabled={active || dirty}
          onClick={() => popup("workspace")}
        >
          {spec.name}
          <ChevronsUpDown />
        </button>
        <span className="slash">/</span>
        <div className="line crumb">
          <Workflow size={16} />
          Workflow
        </div>
        <div className="push line right">
          <a
            className="button"
            href={
              process.env.NODE_ENV === "development"
                ? "/preview"
                : "/preview.html"
            }
            target="_blank"
            rel="noopener"
            title="Open loop preview"
            aria-label="Open loop preview"
          >
            <Workflow />
            <span className="crumb">Loop preview</span>
          </a>
          <button
            title="Run history"
            className="quiet"
            disabled={active || dirty}
            onClick={() =>
              attempt(async () => {
                log(await api<Session[]>(endpoint + "/runs"));
                popup("history");
              })
            }
          >
            <History />
            <span>Run history</span>
          </button>
          <button
            title="SystemSpec"
            className="quiet"
            onClick={() => popup("json")}
          >
            <Code2 />
          </button>
          <button
            title="Toggle theme"
            className="quiet"
            onClick={() => {
              localStorage.setItem("studio-theme", dark ? "light" : "dark");
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </div>
      </header>
      <div className="line toolbar">
        <div className="line heading">
          <h1>
            00Q <span>Outbound</span>
          </h1>
          <span className="version">
            v{shown.revision}
            {dirty ? "*" : ""}
          </span>
        </div>
        <button
          className="lead"
          disabled={active}
          onClick={() => popup("lead")}
        >
          <Building2 />
          <b>{lead}</b>
          {owner?.person && <span>· {owner.person}</span>}
          <ChevronDown />
        </button>
        <div className="line actions">
          {active ? (
            <>
              <button
                disabled={!automatic || busy}
                onClick={() => control("pause")}
              >
                <Pause />
                Pause
              </button>
              <button disabled={busy} onClick={() => control("stop")}>
                <Square />
                Stop
              </button>
              {waiting ? (
                <button
                  className="primary"
                  onClick={() => focus(last!.node, true)}
                >
                  <Check />
                  Review
                </button>
              ) : (
                !automatic && (
                  <>
                    <button disabled={busy} onClick={() => control("step")}>
                      <StepForward />
                      Step
                    </button>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => control("resume")}
                    >
                      <Play />
                      Resume
                    </button>
                  </>
                )
              )}
            </>
          ) : (
            <>
              {rid && (
                <button onClick={reset} title="Back to editor">
                  <ArrowLeft />
                  Edit workflow
                </button>
              )}
              <button disabled={busy || !canStart} onClick={() => run(true)}>
                <StepForward />
                Step
              </button>
              <button
                className="primary"
                disabled={busy || !canStart}
                onClick={() => run()}
              >
                <Play fill="currentColor" />
                Run lead
              </button>
            </>
          )}
        </div>
      </div>
      <section className="workspacebody">
        <div className="workarea">
          <div className="stage">
            <Graph
              steps={shown.nodes}
              selected={open ? node.id : ""}
              events={events}
              company={lead}
              now={now}
              onSelect={(id) => {
                follow(false);
                focus(id, !!rid);
              }}
              onMove={(id, x, y) => {
                const n = spec.nodes.find((n) => n.id === id);
                if (n) edit({ ...n, x, y });
              }}
              locked={!!pin}
              dark={dark}
              sidebar={open}
            />
            <div className="line overlay">
              <div className="line flag">
                <span className={"status " + (historical ? "" : status)}>
                  <i />
                  {runState}
                </span>
                <span>
                  {rid
                    ? completed + " / " + shown.nodes.length + " resolved"
                    : shown.nodes.length + " nodes"}
                </span>
              </div>
              {!pin ? (
                <button
                  className="push"
                  disabled={busy || dirty}
                  onClick={() => popup("generate")}
                >
                  <Sparkles />
                  Generate
                </button>
              ) : (
                <button
                  className="push"
                  onClick={() => {
                    follow(true);
                    focus(last?.node || node.id, true);
                  }}
                >
                  <Activity />
                  {following ? "Following" : "Follow step"}
                </button>
              )}
            </div>
            <div className="line safety">
              <LockKeyhole size={13} />
              Local only · Drafts only
            </div>
          </div>
          <div className="transport">
            <div className="line timeline">
              <button
                className="quiet"
                title="Previous step"
                disabled={!rid || active}
                onClick={() => replay.stepBack()}
              >
                <SkipBack />
              </button>
              <button
                title={replay.playing ? "Pause replay" : "Replay"}
                className="quiet"
                disabled={!rid || active}
                onClick={playback}
              >
                {replay.playing ? <Pause /> : <Play fill="currentColor" />}
              </button>
              <button
                className="quiet"
                title="Next step"
                disabled={!rid || active}
                onClick={() => replay.stepForward()}
              >
                <SkipForward />
              </button>
              <input
                type="range"
                aria-label="Replay events"
                min={0}
                max={all.length || 1}
                value={replay.cursor}
                disabled={!rid || active}
                onChange={(e) => {
                  replay.seek(+e.target.value);
                  follow(true);
                  setTab("Live trace");
                }}
              />
              <span className="micro">
                {replay.cursor} / {all.length}
              </span>
              <button
                className="quiet waterfall"
                title="Trace waterfall"
                aria-pressed={waterfall}
                onClick={() => expand(!waterfall)}
              >
                <Activity />
                Trace
                <ChevronDown />
              </button>
            </div>
            {waterfall && (
              <div className="water">
                {shown.nodes.map((n) => {
                  const group = events.filter((e) => e.node === n.id),
                    begin = group.find((e) => e.type === "start")?.ts;
                  const end = group.at(-1)?.ts || begin;
                  const scale = Math.max(1, now - first);
                  return (
                    <button
                      key={n.id}
                      onClick={() => {
                        focus(n.id, true);
                        follow(false);
                      }}
                    >
                      <span>{n.name}</span>
                      <div>
                        {begin && end && (
                          <b
                            style={{
                              left: (100 * (begin - first)) / scale + "%",
                              width: (100 * (end - begin)) / scale + "%",
                            }}
                          />
                        )}
                      </div>
                      <span>{begin && end ? clock(end - begin) : "—"}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        {open && (
          <Drawer
            key={node.id + ":" + rid}
            node={node}
            directory={directory}
            tab={tab}
            onTab={(t) => {
              setTab(t);
              follow(false);
            }}
            close={() => show(false)}
            edit={edit}
            save={() => attempt(() => save())}
            dirty={dirty}
            locked={!!pin}
            events={events.filter((e) => e.node === node.id)}
            company={lead}
            now={now}
            review={review}
            draft={
              editing && editing.seq === review?.seq
                ? editing.packet
                : review?.packet
            }
            setDraft={(packet) =>
              review && editDraft({ seq: review.seq, packet })
            }
            action={control}
            busy={busy}
            revision={shown.revision}
            versions={() => popup("versions")}
            replay={historical}
          />
        )}
      </section>
      {modal && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) dialog("");
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={modalNames[modal]}
            className="popup"
          >
            <header className="line">
              <strong>{modalNames[modal]}</strong>
              <button className="quiet push" onClick={() => dialog("")}>
                <X />
              </button>
            </header>
            {modal === "lead" && (
              <>
                <input
                  type="search"
                  placeholder="Search companies and owners"
                  autoFocus
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <div className="results">
                  {directory.leads
                    .filter((l) =>
                      (l.company + " " + l.person)
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )
                    .map((l) => (
                      <button
                        key={l.company}
                        onClick={() => {
                          reset();
                          choose(l.company);
                          dialog("");
                        }}
                      >
                        <b>{l.company}</b>
                        {l.person}
                        <span className="push micro">{pretty(l.bucket)}</span>
                      </button>
                    ))}
                </div>
              </>
            )}
            {modal === "workspace" && (
              <>
                {directory.systems.map((s) => (
                  <button
                    className="full"
                    key={s.workspace_id}
                    onClick={() => attempt(() => load(s.workspace_id))}
                  >
                    {s.name}
                    {s.workspace_id === sid && <Check />}
                  </button>
                ))}
                <label>
                  New system
                  <input
                    autoFocus
                    placeholder="Workspace name"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <p>
                  Each workspace has its own 00Q configuration and history. All
                  use this Mac’s account files.
                </p>
                <button
                  className="primary"
                  disabled={!query.trim() || busy}
                  onClick={() =>
                    attempt(async () => {
                      const s = await api<System>("/systems", { name: query });
                      setDirectory(await api<Directory>("/systems"));
                      await load(s.workspace_id);
                    })
                  }
                >
                  <Plus />
                  Create system
                </button>
              </>
            )}
            {modal === "history" && (
              <div className="results">
                {!history.length && <p>Run a lead to record its trace here.</p>}
                {history.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => attempt(() => openRun(s.id))}
                  >
                    <RotateCcw />
                    <b>{s.company}</b>
                    <span>{new Date(s.ts).toLocaleString()}</span>
                    <span className="push">{pretty(s.status)}</span>
                  </button>
                ))}
              </div>
            )}
            {modal === "generate" && (
              <>
                <textarea
                  rows={5}
                  autoFocus
                  placeholder="Research open roles, add an extra approval step and write a short email."
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  aria-label="Generator"
                  value={generator}
                  onChange={(e) => setGenerator(e.target.value)}
                >
                  <option value="Pilot template">Local rules</option>
                  {directory.models.slice(2).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <p>
                  Try “Add an extra review if no roles were found.” You can
                  change the condition in the new step’s config. The final
                  approval always runs before handoff.
                </p>
                <button
                  className="primary"
                  disabled={!query.trim() || busy}
                  onClick={() =>
                    attempt(async () => {
                      const next = await api<System>("/systems/generate", {
                        workspace_id: sid,
                        revision: spec.revision,
                        motion: query,
                        model: generator,
                      });
                      setSpec(next);
                      dialog("");
                      setTab("Config");
                      focus(
                        next.nodes.length > spec.nodes.length
                          ? next.nodes.at(-4)!.id
                          : "draft_copy",
                        false,
                      );
                    })
                  }
                >
                  <Sparkles />
                  Update workflow
                </button>
              </>
            )}
            {modal === "json" && (
              <>
                <textarea
                  aria-label="SystemSpec"
                  rows={22}
                  value={query}
                  readOnly={!!pin}
                  onChange={(e) => search(e.target.value)}
                />
                <button
                  className="primary"
                  disabled={!!pin || busy}
                  onClick={() =>
                    attempt(async () => {
                      await save(JSON.parse(query));
                      dialog("");
                    })
                  }
                >
                  Validate &amp; save
                </button>
              </>
            )}
            {modal === "versions" && (
              <div className="results">
                {Array.from(
                  { length: spec.revision },
                  (_, i) => spec.revision - i,
                ).map((v) => (
                  <button
                    key={v}
                    onClick={() =>
                      attempt(async () => {
                        const previous = (
                          await api<System>(endpoint + "/versions/" + v)
                        ).nodes.find((x) => x.id === node.id);
                        if (!previous)
                          throw Error("Step is missing from this version.");
                        edit({ ...node, prompt: previous.prompt });
                        dialog("");
                      })
                    }
                  >
                    Workflow v{v}
                    <span className="push">Load prompt</span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {error && (
        <div role="alert" className="error line">
          {error}
          <button className="quiet push" onClick={() => warn("")}>
            <X />
          </button>
        </div>
      )}
    </main>
  );
}

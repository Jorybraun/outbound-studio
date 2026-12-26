"use client";
import { useEffect, useState, useRef, useMemo } from "react";
import {
  ArrowLeft,
  History,
  Users,
  ChevronDown,
  Braces,
  Check,
  Download,
  Layers3,
  Moon,
  Plus,
  Sun,
  X,
  LockKeyhole,
} from "lucide-react";
import { Graph } from "../graph";
import {
  chain,
  cards,
  toGraph,
  makeAgent,
  storageKey,
  positions,
  type Layout,
} from "./chain";
import { type Graph as Definition, type Specialist } from "./contract";
import { AgentForm, FixedStep } from "./inspector";
import { useSample } from "./sample";
import { initial, restore, Workflows, type Library } from "./library";
import { ActivityView } from "./activity-view";
import { MissionExport, downloadJSON } from "./mission-export";
import "./editor.css";
import "./activity.css";
import { PeopleView } from "./people-view";
import "./people.css";
function FlowFile({
  graph,
  close,
  apply,
}: {
  graph: Definition;
  close: () => void;
  apply: (graph: Definition) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [exporting, setExporting] = useState(false);
  const [json, set] = useState(JSON.stringify(graph, null, 2)),
    [error, warn] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function checked(action: (graph: Definition) => void) {
    try {
      if (json.length > 64000) throw Error("Choose a file smaller than 64 KB.");
      action(chain(JSON.parse(json)).graph);
      warn("");
    } catch (e) {
      warn(
        e instanceof SyntaxError
          ? "Check the JSON syntax."
          : e instanceof Error
            ? e.message
            : "Could not open this file.",
      );
    }
  }
  return (
    <dialog
      className="ac-file"
      ref={ref}
      onCancel={close}
      aria-label="Workflow file"
    >
      <div className="line">
        <Braces />
        <strong>Workflow file</strong>
        <button className="quiet push" onClick={close} aria-label="Close file">
          <X />
        </button>
      </div>
      <div role="group" aria-label="File type" className="ac-file-options">
        <button
          aria-pressed={!exporting}
          onClick={() => {
            setExporting(false);
            warn("");
          }}
        >
          Workflow JSON
        </button>
        <button
          aria-pressed={exporting}
          onClick={() => checked(() => setExporting(true))}
        >
          Eve mission
        </button>
      </div>
      <div hidden={!exporting}>
        <MissionExport checked={checked} clearError={() => warn("")} />
      </div>
      <div hidden={exporting}>
        <p>
          Includes purposes, tools, connections and the review step. Keep
          secrets and private records out of the definition. New versions open
          as separate workflows.
        </p>
        <textarea
          aria-label="Workflow JSON"
          value={json}
          spellCheck={false}
          onChange={(e) => {
            set(e.target.value);
            warn("");
          }}
        />
        <div className="line ac-workflow-actions">
          <label className="button">
            Import
            <input
              type="file"
              accept=".json"
              aria-label="Import workflow"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  if (f.size > 64000) throw Error();
                  set(await f.text());
                  warn("");
                } catch {
                  warn("Choose a readable JSON file below 64 KB.");
                }
              }}
            />
          </label>
          <button
            onClick={() =>
              checked((g) => downloadJSON("agents.outbound.json", g))
            }
          >
            <Download />
            Download workflow
          </button>
          <button className="primary push" onClick={() => checked(apply)}>
            Load workflow
          </button>
        </div>
      </div>
      {error && (
        <p className="ac-note" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}
export default function Builder() {
  const [log, openLog] = useState<
    | "work-log"
    | "sources"
    | "recovery"
    | "rewrite"
    | "factory"
    | "daily"
    | "audiences"
    | "people"
    | null
  >(null);
  useEffect(() => {
    const sync = () => {
      const tab = window.location.hash.slice(1);
      openLog(
        tab === "sources" ||
          tab === "work-log" ||
          tab === "recovery" ||
          tab === "rewrite" ||
          tab === "factory" ||
          tab === "daily" ||
          tab === "audiences" ||
          tab === "people"
          ? tab
          : null,
      );
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [library, update] = useState<Library>(initial);
  const [choosing, setChoosing] = useState(false);
  const [dirty, mark] = useState(false);
  const flow = library.flows[library.current];
  const [dark, theme] = useState(false),
    [ready, init] = useState(false),
    [message, say] = useState(""),
    [error, warn] = useState("");
  const [selected, pick] = useState("read_role"),
    [adding, create] = useState<Specialist>(),
    [show, inspect] = useState(true),
    [file, display] = useState(false);
  const [invalid, block] = useState(false),
    [reset, refresh] = useState(0);
  const raw = useRef<string | null>(null);
  const { agents, note } = useMemo(() => chain(flow.graph), [flow.graph]);
  const steps = useMemo(
    () => cards(agents, flow.layout),
    [agents, flow.layout],
  );
  const sample = useSample(flow.graph, agents);
  const chosen = agents.find((a) => a.id === selected);
  const parent = adding
    ? (chosen?.id ??
      (selected === "ingest_gate" ? selected : agents.at(-1)?.id))
    : agents[agents.findIndex((a) => a === chosen) - 1]?.id;
  const editor = adding ?? chosen;
  useEffect(() => {
    document.title = "Agent builder · Outbound Studio";
    try {
      theme(localStorage.getItem("studio-theme") === "dark");
      raw.current = localStorage.getItem(storageKey);
      if (raw.current) {
        const saved = restore(raw.current);
        const { agents } = chain(saved.flows[saved.current].graph);
        update(saved);
        pick(agents[0]?.id ?? "ingest_gate");
      }
    } catch {
      warn(
        "The saved flow could not be opened. Load a valid workflow file to recover.",
      );
      block(true);
    }
    inspect(innerWidth > 800);
    init(true);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const preserve = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", preserve);
    return () => window.removeEventListener("beforeunload", preserve);
  }, [dirty]);
  function persist(
    graph: Definition,
    layout: Layout,
    notice: string,
    force = false,
    current = library.current,
  ) {
    try {
      if (invalid && !force)
        throw Error("Load a valid workflow file before editing.");
      if (raw.current !== localStorage.getItem(storageKey))
        throw Error("Another tab updated the workflow. Reload before saving.");
      const flows = [...library.flows];
      if (!positions.safeParse(layout).success)
        throw Error("Move the card closer to the workflow.");
      flows[current] = { graph, layout };
      const data = JSON.stringify({ flows, current });
      if (invalid && raw.current !== null)
        localStorage.setItem(
          storageKey + ".backup." + crypto.randomUUID(),
          raw.current,
        );
      localStorage.setItem(storageKey, data);
      raw.current = data;
      update({ flows, current });
      block(false);
      say(notice);
      warn("");
      return true;
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check browser storage.");
      return false;
    }
  }
  function openWorkflow(
    graph: Definition,
    layout: Layout,
    index: number,
    force = false,
  ) {
    if (!persist(graph, layout, "Workflow loaded", force, index)) return;
    display(false);
    setChoosing(false);
    select(chain(graph).agents[0]?.id ?? "ingest_gate");
  }
  function select(id: string) {
    mark(false);
    pick(id);
    create(undefined);
    inspect(true);
    refresh((v) => v + 1);
  }
  function replace(list: Specialist[], current: string, action: string) {
    try {
      const graph = toGraph(flow.graph.name, list, note);
      const same =
        agents.map((a) => a.id).join(" ") === list.map((a) => a.id).join(" ");
      if (persist(graph, same ? flow.layout : {}, action)) select(current);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check the flow.");
    }
  }
  function closePanel() {
    if (
      [
        "#work-log",
        "#sources",
        "#recovery",
        "#rewrite",
        "#factory",
        "#daily",
        "#audiences",
        "#people",
      ].includes(window.location.hash)
    )
      history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    openLog(null);
  }
  if (!ready) return <main className="loading">Opening the canvas…</main>;
  return (
    <main className="ac" data-theme={dark ? "dark" : "light"}>
      <header className="topbar line">
        <div className="line brand">
          <span className="brandmark">
            <Layers3 />
          </span>
          Outbound Studio
        </div>
        <span className="slash">/</span>
        <span className="crumb">Agent builder</span>
        <div className="push line">
          <button
            className="quiet wa-button"
            onClick={() => {
              history.replaceState(null, "", "#people");
              openLog("people");
            }}
          >
            <Users /> People
          </button>
          <button
            className="quiet wa-button"
            onClick={() => openLog("work-log")}
          >
            <History />
            Work log
          </button>
          <a
            className="line wa-back"
            aria-label="Preview"
            href={
              process.env.NODE_ENV === "development"
                ? "/preview"
                : "/preview.html"
            }
          >
            <ArrowLeft size={14} />
            Preview
          </a>
          <button
            className="quiet"
            title="Toggle theme"
            aria-label="Toggle theme"
            onClick={() => {
              theme(!dark);
              try {
                localStorage.setItem("studio-theme", dark ? "light" : "dark");
              } catch {}
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </div>
      </header>
      <div className="toolbar line">
        <div>
          <h1>
            <button
              className="quiet ac-title"
              disabled={!!sample.panel || dirty || !!adding || invalid}
              aria-label="Switch workflow"
              onClick={() => setChoosing(true)}
            >
              <span>{flow.graph.name}</span>
              <ChevronDown />
            </button>
          </h1>
          <p>
            {agents.length} {agents.length === 1 ? "agent" : "agents"} · Local
            workflow
          </p>
        </div>
        {sample.panel ? (
          <button className="push" onClick={sample.end}>
            End test
          </button>
        ) : (
          <>
            <button
              className="push"
              disabled={dirty || !!adding}
              title="Workflow file"
              aria-label="Workflow file"
              onClick={() => display(true)}
            >
              <Braces />
              <span>File</span>
            </button>
            <button
              className="ac-test"
              disabled={!!adding || dirty || invalid}
              aria-label="Test flow"
              title="Test the saved workflow with fictional data"
              onClick={() => sample.start()}
            >
              Test<span> flow</span>
            </button>
            <button
              className="primary"
              disabled={!!adding || dirty || invalid || agents.length >= 10}
              onClick={() => {
                create(makeAgent());
                inspect(true);
                say("");
              }}
            >
              <Plus />
              Add agent
            </button>
          </>
        )}
      </div>
      {error && (
        <div role="alert" className="ac-alert">
          {error}
        </div>
      )}
      <div className="workspacebody">
        <section className="workarea">
          <div className="stage">
            <Graph
              steps={steps}
              events={sample.events ?? []}
              selected={sample.current ?? (adding ? "" : selected)}
              company=""
              now={0}
              onSelect={
                sample.panel
                  ? () => {}
                  : dirty || adding
                    ? () => say("Save or discard your edits first")
                    : select
              }
              locked={invalid || dirty || !!adding || !!sample.panel}
              dark={dark}
              sidebar={show || !!sample.panel}
              rowBreak={Math.ceil(steps.length / 2)}
              onMove={(key, x, y) =>
                persist(
                  flow.graph,
                  {
                    ...flow.layout,
                    [key]: {
                      x: Math.max(-10000, Math.min(10000, x)),
                      y: Math.max(-10000, Math.min(10000, y)),
                    },
                  },
                  "Layout saved",
                )
              }
            />
          </div>
          <div className="ac-bottom line">
            <LockKeyhole size={13} />{" "}
            {sample.panel
              ? "Testing saved steps · No model calls"
              : "Draft only · No live model running"}
            {message && !sample.panel && (
              <span role="status" className="line push">
                <Check size={13} />
                {message}
              </span>
            )}
          </div>
        </section>
        {sample.panel}
        {show && (
          <aside hidden={!!sample.panel}>
            <button
              className="quiet ac-close"
              aria-label="Close settings"
              disabled={dirty}
              onClick={() => {
                inspect(false);
                create(undefined);
              }}
            >
              <X />
            </button>
            {editor ? (
              <AgentForm
                key={editor.id + reset}
                value={editor}
                mark={mark}
                agents={agents}
                after={parent ?? "ingest_gate"}
                save={(agent, after) => {
                  const list = agents.filter((a) => a.id !== agent.id);
                  list.splice(
                    list.findIndex((a) => a.id === after) + 1,
                    0,
                    agent,
                  );
                  replace(
                    list,
                    agent.id,
                    adding ? "Agent added" : "Agent saved",
                  );
                }}
                cancel={() => {
                  mark(false);
                  create(undefined);
                  refresh((v) => v + 1);
                }}
                remove={
                  adding
                    ? undefined
                    : () =>
                        replace(
                          agents.filter((a) => a.id !== selected),
                          parent ?? "ingest_gate",
                          "Agent removed",
                        )
                }
              />
            ) : (
              <FixedStep
                key={selected + reset}
                id={selected}
                mark={mark}
                from={agents.at(-1)?.output ?? "the company record"}
                note={note}
                save={(d) => {
                  try {
                    if (
                      persist(
                        toGraph(flow.graph.name, agents, d),
                        flow.layout,
                        "Template saved",
                      )
                    )
                      select("note");
                  } catch (e) {
                    warn(
                      e instanceof Error ? e.message : "Check the template.",
                    );
                  }
                }}
              />
            )}
          </aside>
        )}
      </div>
      {log === "people" ? (
        <PeopleView close={closePanel} />
      ) : (
        log && (
          <ActivityView
            graph={flow.graph}
            key={log}
            initial={log}
            close={closePanel}
          />
        )
      )}
      {choosing && (
        <Workflows
          library={library}
          close={() => setChoosing(false)}
          open={(i) =>
            openWorkflow(library.flows[i].graph, library.flows[i].layout, i)
          }
          create={(s) => openWorkflow(s.graph, s.layout, library.flows.length)}
        />
      )}
      {file && (
        <FlowFile
          graph={flow.graph}
          close={() => display(false)}
          apply={(g) => {
            const found = library.flows.findIndex(
              (item) => JSON.stringify(item.graph) === JSON.stringify(g),
            );
            if (found >= 0)
              return openWorkflow(g, library.flows[found].layout, found, true);
            const root = g.name.slice(0, 166);
            let name = g.name,
              i = 2;
            while (
              library.flows.some(
                (f) => f.graph.name.toLowerCase() === name.toLowerCase(),
              )
            )
              name = root + " (" + i++ + ")";
            openWorkflow({ ...g, name }, {}, library.flows.length, true);
          }}
        />
      )}
    </main>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Braces,
  Check,
  ChevronRight,
  FlaskConical,
  GitBranch,
  Layers3,
  Moon,
  Network,
  Play,
  RotateCcw,
  Sun,
  Users,
  Workflow,
} from "lucide-react";
import { type Guide } from "./guide";
import { Architecture } from "./architecture";
import { Files, Reset } from "./files";
import { StepCards, LoopList, flows } from "./canvas";
import { Inspector } from "./inspector";
import { Records } from "./records";
import {
  fresh,
  planSchema,
  storeSchema,
  template,
  type Op,
  type Store,
  type Step,
  type Plan,
} from "./contract";
import {
  apply,
  evaluateStep,
  preview,
  samples,
  validateRecords,
} from "./simulate";
import "./preview.css";
import { PipelinePanel } from "./pipeline/panel";
import { Funnel } from "lucide-react";

const storeKey = "studio.loop-preview.v1";
export function LoopStudio({ guide }: { guide: Guide }) {
  const [data, setData] = useState<Store>(fresh);
  const [ready, init] = useState(false);
  const [error, warn] = useState("");
  const [dark, setDark] = useState(false);
  const [view, display] = useState<"loops" | "records" | "pipeline">("loops");
  const [help, showHelp] = useState(false);
  const [which, select] = useState<Op>("find");
  const [sample, pick] = useState(0);
  const [adding, add] = useState(false);
  const [file, editFile] = useState<Plan | Step>();
  const [reset, confirm] = useState(false);
  const [result, report] = useState("");
  const [revision, refresh] = useState(0);
  const board = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const architectureButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    try {
      setDark(localStorage.getItem("studio-theme") === "dark");
      const saved = localStorage.getItem(storeKey);
      if (saved) setData(validateRecords(storeSchema.parse(JSON.parse(saved))));
    } catch {
      warn(
        "Saved examples could not be opened. Reset the preview before editing.",
      );
    }
    function navigate() {
      const hash = window.location.hash;
      display(
        ["#pipeline", "#handoffs"].includes(hash)
          ? "pipeline"
          : hash === "#records"
            ? "records"
            : "loops",
      );
    }
    navigate();
    window.addEventListener("hashchange", navigate);
    init(true);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  function toggleTheme() {
    setDark(!dark);
    try {
      localStorage.setItem("studio-theme", dark ? "light" : "dark");
    } catch {}
  }
  function persist(value: Store, force = false) {
    if (error && !force) return false;
    try {
      const checked = storeSchema.parse(value);
      localStorage.setItem(storeKey, JSON.stringify(checked));
      setData(checked);
      warn("");
      return true;
    } catch {
      warn(
        "Your browser could not save the preview. Check storage access, then reload or reset.",
      );
      return false;
    }
  }
  const plan = data.plan,
    second = which === "draft",
    steps = second ? [plan.review] : plan.steps;
  const selected = steps.find((s) => s.operation === which) ?? steps[0];
  const paths = samples.map((s) => preview(plan, s));
  const path = paths[sample];
  const contact =
    data.people.find((p) => p.eventId === samples[sample].eventId) ??
    data.people[0];
  const example = second
    ? contact
      ? evaluateStep(plan.review, contact)
      : undefined
    : path.find((x) => x.step.operation === which);
  const hasSave = plan.steps.some((x) => x.operation === "save");
  const available = (["filter", "save"] as const).filter(
    (op) => !plan.steps.some((s) => s.operation === op),
  );
  function goto(op: Op, showDetails = false) {
    select(op);
    add(false);
    display("loops");
    if (second !== (op === "draft")) report("");
    requestAnimationFrame(() => {
      const el = showDetails ? detail.current : board.current;
      if (el) {
        el.scrollTop = 0;
        if (matchMedia("(max-width: 900px)").matches)
          el.scrollIntoView({ block: "start" });
      }
    });
  }
  function change(next: Plan, op: Op, message: string) {
    const parsed = planSchema.safeParse(next);
    if (!parsed.success) {
      warn("These steps don’t connect. Reload to return to your saved loop.");
      return;
    }
    if (!persist({ ...data, plan: parsed.data })) return;
    goto(op);
    refresh((n) => n + 1);
    report(message);
    editFile(undefined);
  }
  function update(step: Step) {
    const next =
      step.operation === "draft"
        ? { ...plan, review: step }
        : {
            ...plan,
            steps: plan.steps.map((s) =>
              s.operation === step.operation ? step : s,
            ),
          };
    change(next, step.operation, "Step saved. Simulate to see new results.");
  }
  function insert(op: "filter" | "save") {
    const next = [...plan.steps];
    next.splice(op === "filter" ? 3 : next.length, 0, template(op));
    change(
      { ...plan, steps: next },
      op,
      op === "save"
        ? "Ready to save contacts. Simulate the accounts."
        : "Filter added. Configure a title to match.",
    );
    requestAnimationFrame(() =>
      board.current
        ?.querySelector('[data-operation="' + op + '"]')
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  function simulate() {
    const next = apply(data, second ? "review" : "discovery");
    const people = next.people.length - data.people.length,
      drafts = next.drafts.length - data.drafts.length;
    const matches = paths.filter((p) => p.at(-1)?.output).length;
    if (!persist(next)) return;
    const text = second
      ? drafts
        ? drafts +
          " new draft" +
          (drafts === 1 ? "" : "s") +
          " ready for review."
        : "All saved people already have drafts."
      : !matches
        ? "No matches. Inspect the sample accounts to see why."
        : !hasSave
          ? matches + " matched. Add Save to People to keep the results."
          : people === 0
            ? "Already saved. No duplicate people or drafts."
            : people +
              " new " +
              (people === 1 ? "person" : "people") +
              " saved · " +
              drafts +
              " new draft" +
              (drafts === 1 ? "" : "s");
    report(text);
  }

  if (!ready) return <main className="loading">Opening examples…</main>;
  return (
    <>
      {help && (
        <Architecture
          backLabel={
            view === "pipeline"
              ? "Back to pipeline"
              : view === "records"
                ? "Back to records"
                : "Back to loops"
          }
          guide={guide}
          dark={dark}
          toggleTheme={toggleTheme}
          close={() => {
            showHelp(false);
            requestAnimationFrame(() => architectureButton.current?.focus());
          }}
        />
      )}
      <div hidden={help}>
        <main className="lp" data-theme={dark ? "dark" : "light"}>
          <header className="topbar line">
            <div className="line brand">
              <span className="brandmark">
                <Layers3 />
              </span>
              Outbound Studio
            </div>
            <span className="lp-demo">
              <FlaskConical size={13} />
              Preview
            </span>
            <nav className="line">
              <a
                className="ac-link"
                href={process.env.NODE_ENV === "development" ? "/agents" : "/agents.html"}
              >
                Agents
              </a>
              <button
                className="quiet"
                aria-pressed={view === "pipeline"}
                onClick={() => {
                  if (view !== "pipeline") {
                    window.location.hash = "pipeline";
                    display("pipeline");
                  }
                }}
              >
                <Funnel />
                Pipeline
              </button>
              <button
                className="quiet"
                aria-pressed={view === "loops"}
                onClick={() => {
                  if (view !== "loops") {
                    window.location.hash = "loops";
                    display("loops");
                  }
                }}
              >
                <Workflow />
                Loops
              </button>
              <button
                className="quiet"
                aria-pressed={view === "records"}
                onClick={() => {
                  if (view !== "records") {
                    window.location.hash = "records";
                    display("records");
                  }
                }}
              >
                <Users />
                Records <span className="count">{data.people.length}</span>
              </button>
              <button
                className="quiet"
                ref={architectureButton}
                onClick={() => showHelp(true)}
              >
                <Network />
                Architecture
              </button>
            </nav>
            <div className="line lp-tools push">
              {view !== "pipeline" && (
                <>
                  <button
                    className="quiet"
                    aria-label="Open loop files"
                    title="Open loop files"
                    onClick={() => editFile(plan)}
                  >
                    <Braces />
                  </button>
                  <button
                    className="quiet"
                    aria-label="Reset preview"
                    title="Reset preview"
                    onClick={() => confirm(true)}
                  >
                    <RotateCcw />
                  </button>
                </>
              )}
              <button
                className="quiet"
                aria-label="Toggle theme"
                title="Toggle theme"
                onClick={toggleTheme}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
            </div>
          </header>
          {error && (
            <div className="lp-error" role="alert">
              {error}{" "}
              <button onClick={() => confirm(true)}>Reset preview</button>
            </div>
          )}
          {view === "pipeline" ? (
            <PipelinePanel />
          ) : view === "records" ? (
            <Records
              store={data}
              loops={(op, id) => {
                if (id) pick(samples.findIndex((s) => s.eventId === id));
                goto(op);
              }}
            />
          ) : (
            <div className="lp-layout">
              <LoopList
                second={second}
                people={data.people}
                paths={paths}
                sample={sample}
                contact={contact}
                goto={goto}
                pick={pick}
              />
              <section className="lp-center">
                <div className="lp-heading line">
                  <div>
                    <h1>{flows[Number(second)]}</h1>
                    <p>
                      {second
                        ? "From a saved person to a reviewable draft"
                        : "From a new opening to a named contact"}
                    </p>
                  </div>
                  <button
                    disabled={!!error || (second && !data.people.length)}
                    className="push primary"
                    onClick={simulate}
                  >
                    <Play size={14} />
                    Simulate{!second ? " " + samples.length + " accounts" : ""}
                  </button>
                </div>
                {result && (
                  <div className="lp-result line" role="status">
                    <Check size={15} />
                    <span>{result}</span>
                    {!!data.people.length && (
                      <button
                        className="quiet push"
                        onClick={() => display("records")}
                      >
                        See records <ArrowRight />
                      </button>
                    )}
                  </div>
                )}
                <div ref={board} className="lp-board">
                  <div className="lp-stack">
                    {second && (
                      <label className="lp-trigger">
                        Start this loop
                        <select
                          aria-label="Draft trigger"
                          value={plan.trigger}
                          onChange={(e) =>
                            change(
                              {
                                ...plan,
                                trigger: e.target.value as Plan["trigger"],
                              },
                              "draft",
                              "Trigger saved. Existing records stay unchanged.",
                            )
                          }
                        >
                          <option value="person_added">
                            When a person is added
                          </option>
                          <option value="manual">Only when I simulate</option>
                        </select>
                      </label>
                    )}
                    <StepCards
                      steps={steps}
                      outcomes={second ? (example ? [example] : []) : path}
                      selected={adding ? undefined : selected}
                      canAdd={available.length > 0}
                      inspect={(op) => goto(op, true)}
                      insert={() => {
                        add(true);
                        requestAnimationFrame(() =>
                          detail.current?.scrollIntoView({ block: "nearest" }),
                        );
                      }}
                    />
                    {!second && hasSave && (
                      <button
                        className="lp-handoff"
                        onClick={() => goto("draft")}
                      >
                        <GitBranch />
                        {plan.trigger === "person_added"
                          ? "New person → Prepare drafts"
                          : "Prepare drafts · Manual"}
                        <ChevronRight />
                      </button>
                    )}
                    {second && (
                      <button
                        className="lp-handoff"
                        onClick={() => display("records")}
                      >
                        <Users />
                        Open saved people and drafts
                        <ChevronRight />
                      </button>
                    )}
                  </div>
                </div>
                <div className="lp-caption line">
                  <FlaskConical size={14} />
                  Example path ·{" "}
                  {second
                    ? (contact?.person ?? "Waiting for a person")
                    : samples[sample].company}
                  <span className="push">Nothing sends</span>
                </div>
              </section>
              <div className="lp-detail" ref={detail}>
                {adding ? (
                  <div className="lp-inspect">
                    <h2>Add a step</h2>
                    <p>Choose an action that accepts a contact match.</p>
                    {available.map((op) => (
                      <button
                        className="lp-option"
                        key={op}
                        onClick={() => insert(op)}
                      >
                        <b>{template(op).name}</b>
                        <span>
                          {op === "save"
                            ? "Keep people for other workflows and future visits."
                            : "Check the job title before saving."}
                        </span>
                      </button>
                    ))}
                    <button onClick={() => add(false)}>Cancel</button>
                  </div>
                ) : (
                  <Inspector
                    hasSave={hasSave}
                    key={selected.operation + revision}
                    step={selected}
                    example={example}
                    company={
                      second
                        ? (contact?.company ?? "No contacts")
                        : samples[sample].company
                    }
                    update={update}
                    file={() => editFile(selected)}
                    remove={() =>
                      change(
                        {
                          ...plan,
                          steps: plan.steps.filter(
                            (x) => x.operation !== selected.operation,
                          ),
                        },
                        "find",
                        "Step removed. Saved records have been kept.",
                      )
                    }
                  />
                )}
              </div>
            </div>
          )}
          {file && (
            <Files
              value={file}
              close={() => editFile(undefined)}
              apply={(value) => {
                "operation" in value
                  ? update(value)
                  : change(
                      value,
                      "watch",
                      "Both loops loaded. Saved people and drafts are unchanged.",
                    );
              }}
            />
          )}
          {reset && (
            <Reset
              close={() => confirm(false)}
              reset={() => {
                if (!persist(fresh(), true)) return;
                pick(0);
                goto("find");
                confirm(false);
                refresh((n) => n + 1);
                report("Examples restored.");
              }}
            />
          )}
        </main>
      </div>
    </>
  );
}

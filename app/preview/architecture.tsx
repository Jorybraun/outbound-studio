"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  BrainCircuit,
  ChevronRight,
  ClipboardCheck,
  Cpu,
  Database,
  FileCode2,
  Files,
  Moon,
  Network,
  ShieldCheck,
  Sun,
  Workflow,
} from "lucide-react";
import type { Guide } from "./guide";
import "./architecture.css";

type Entry = Guide["sections"][number]["entries"][number];
type Props = {
  guide: Guide;
  backLabel: string;
  dark: boolean;
  toggleTheme: () => void;
  close: () => void;
};

const icons = [
  Workflow,
  FileCode2,
  Cpu,
  Activity,
  ShieldCheck,
  ClipboardCheck,
  Database,
  BrainCircuit,
  Files,
];
// Routes use the same three-column geometry as .arch-map. These are module
// relationships, never workflow instructions or executable Studio edges.
const routes = [
  ["A", "B", "M270 75 H365"],
  ["B", "C", "M500 150 V225"],
  ["C", "D", "M568 225 V198 Q568 187 579 187 H854 Q865 187 865 176 V150"],
  ["C", "E", "M365 300 H270"],
  ["C", "F", "M635 300 H730"],
  ["C", "G", "M435 375 V401 Q435 412 424 412 H146 Q135 412 135 423 V450"],
  ["C", "H", "M500 375 V450"],
  ["F", "I", "M865 375 V450"],
];

function Diagram({
  entries,
  active,
  pick,
}: {
  entries: Entry[];
  active: string;
  pick: (id: string) => void;
}) {
  return (
    <div className="arch-map">
      <svg aria-hidden="true" viewBox="0 0 1000 600" preserveAspectRatio="none">
        <defs>
          {["ink", "edge"].map((tone) => (
            <marker
              key={tone}
              id={"arch-" + tone}
              viewBox="0 0 10 10"
              refX="10"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10Z" fill={"var(--" + tone + ")"} />
            </marker>
          ))}
        </defs>
        {routes.map(([a, b, d]) => {
          const tone = a === active || b === active ? "ink" : "edge";
          return (
            <path
              key={a + b}
              d={d}
              fill="none"
              stroke={"var(--" + tone + ")"}
              strokeWidth="1.3"
              vectorEffect="non-scaling-stroke"
              markerEnd={"url(#arch-" + tone + ")"}
            />
          );
        })}
      </svg>
      {entries.map((entry, index) => {
        const Icon = icons[index];
        return (
          <button
            key={entry.id}
            style={{ gridArea: entry.id }}
            aria-label={entry.label}
            aria-pressed={active === entry.id}
            onClick={() => pick(entry.id)}
          >
            <Icon />
            <small>{entry.id}</small>
            <strong>{entry.label}</strong>
            <span>{entry.caption}</span>
          </button>
        );
      })}
    </div>
  );
}

function Detail({ entry, full = false }: { entry: Entry; full?: boolean }) {
  const Heading = full ? "h4" : "h2";
  return (
    <>
      <div className="arch-tag">
        {entry.id} · {entry.caption}
      </div>
      <Heading>{entry.label}</Heading>
      <p className="arch-summary">{entry.summary}</p>
      <dl>
        {entry.facts.map(({ term, text }) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function FullPlan({ guide }: { guide: Guide }) {
  return (
    <div
      className="arch-reader"
      tabIndex={0}
      aria-label="Full plan text"
      role="region"
    >
      <article>
        <h2>{guide.title}</h2>
        <p className="arch-summary">{guide.intro}</p>
        <nav aria-label="Jump to section">
          {guide.sections.map((group, i) => (
            <button
              key={group.name}
              aria-label={"Jump to " + group.name}
              onClick={() => {
                const title = document.getElementById("arch-section-" + i);
                title?.focus({ preventScroll: true });
                title?.scrollIntoView({ block: "start" });
              }}
            >
              {group.name}
            </button>
          ))}
        </nav>
        {guide.sections.map((group, i) => (
          <section key={group.name}>
            <h3 id={"arch-section-" + i} tabIndex={-1}>
              {group.name}
            </h3>
            <p>{group.intro}</p>
            {group.entries.map((entry) => (
              <section key={entry.id}>
                <Detail entry={entry} full />
              </section>
            ))}
          </section>
        ))}
      </article>
    </div>
  );
}

export function Architecture({
  guide,
  dark,
  toggleTheme,
  close,
  backLabel,
}: Props) {
  const [section, setSection] = useState(0);
  const [reading, setReading] = useState(false);
  const [selected, select] = useState("C");
  const [inspecting, inspect] = useState(false);
  const group = guide.sections[section];
  const entry =
    group.entries.find((e) => e.id === selected) ?? group.entries[0];
  const detail = useRef<HTMLElement>(null);
  const board = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const compact = () => window.matchMedia("(max-width: 900px)").matches;

  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    const prior = document.title;
    document.title = "Architecture · Outbound Studio";
    return () => {
      document.title = prior;
    };
  }, []);

  function returnToBoard() {
    inspect(false);
    requestAnimationFrame(() =>
      board.current
        ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
        ?.focus(),
    );
  }

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (reading) setReading(false);
      else if (inspecting && compact()) returnToBoard();
      else close();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  });

  function pick(id: string) {
    select(id);
    inspect(true);
    requestAnimationFrame(() => {
      if (!detail.current) return;
      detail.current.scrollTop = 0;
      if (compact() || detail.current.contains(document.activeElement))
        detail.current.focus({ preventScroll: true });
    });
  }

  function choose(index: number) {
    setReading(false);
    inspect(false);
    setSection(index);
    select(index === 0 ? "C" : guide.sections[index].entries[0].id);
    if (detail.current) detail.current.scrollTop = 0;
  }

  return (
    <main className="architecture" data-theme={dark ? "dark" : "light"}>
      <header className="arch-header">
        <button className="quiet" onClick={close} ref={back}>
          <ArrowLeft />
          {backLabel}
        </button>
        <span className="arch-divider" />
        <h1>
          <Network aria-hidden="true" />
          Architecture
        </h1>
        <button
          className="quiet push"
          title="Toggle theme"
          aria-label="Toggle theme"
          onClick={toggleTheme}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
      </header>
      <nav className="arch-nav" aria-label="Architecture sections">
        {guide.sections.map(({ name }, index) => (
          <button
            key={name}
            aria-pressed={!reading && section === index}
            onClick={() => choose(index)}
          >
            {name}
          </button>
        ))}
        <button aria-pressed={reading} onClick={() => setReading(!reading)}>
          <BookOpen />
          Full plan
        </button>
      </nav>
      {reading ? (
        <FullPlan guide={guide} />
      ) : (
        <div className="arch-body" data-inspecting={inspecting} key={section}>
          <section className="arch-board" aria-label={group.name} ref={board}>
            <header>
              <h2>
                {group.name} <small>{group.entries.length}</small>
              </h2>
              <p>{group.intro}</p>
            </header>
            {section === 0 ? (
              <Diagram entries={group.entries} active={entry.id} pick={pick} />
            ) : (
              <div className="arch-list">
                {group.entries.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => pick(e.id)}
                    aria-pressed={entry.id === e.id}
                  >
                    <small>{e.id}</small>
                    <b>{e.label}</b>
                    <span>{e.caption}</span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            )}
            <p className="arch-note">
              <ShieldCheck aria-hidden="true" />
              {guide.intro}
            </p>
          </section>
          <article
            className="arch-detail"
            ref={detail}
            tabIndex={0}
            aria-label={entry.label}
            aria-live="polite"
          >
            <button className="arch-return" onClick={returnToBoard}>
              <ArrowLeft />
              {group.name}
            </button>
            <Detail entry={entry} />
            {section === 0 && (
              <nav className="arch-links" aria-label="Connected modules">
                <h3>Connected modules</h3>
                {routes
                  .filter(([a, b]) => a === entry.id || b === entry.id)
                  .map(([a, b]) => {
                    const other = group.entries.find(
                      (e) => e.id === (a === entry.id ? b : a),
                    )!;
                    return (
                      <button key={other.id} onClick={() => pick(other.id)}>
                        {other.label}
                        <ChevronRight />
                      </button>
                    );
                  })}
              </nav>
            )}
          </article>
        </div>
      )}
    </main>
  );
}

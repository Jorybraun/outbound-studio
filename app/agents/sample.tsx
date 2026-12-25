import { useMemo, useState } from "react";
import { ArrowRight, RotateCcw, X } from "lucide-react";
import {
  checkGraph,
  type Graph,
  type Specialist,
  evidenceKeys,
  toolLabels,
} from "./contract";
import { examples, follow, projections } from "./records";
import type { RecordEvent } from "../types";

type Result = { field: string; value: string };
function samples() {
  const rows = examples().rows;
  const pick = (fail: string) =>
    rows.find(
      (row) =>
        evidenceKeys.find((r) => row.evidence[r.id].status !== "verified")
          ?.id === fail,
    )!;
  return [
    {
      label: "Eligible company",
      row: rows.find((row) =>
        evidenceKeys.every((r) => row.evidence[r.id].status === "verified"),
      )!,
    },
    { label: "Missing owner", row: pick("owner") },
    { label: "Active hold", row: pick("hold") },
  ];
}
type TestState = { index: number; outputs: Result[] };
export function useSample(definition: Graph, agents: Specialist[]) {
  const [test, set] = useState<TestState>();
  const testing = !!test;
  const fixtures = useMemo(() => (testing ? samples() : []), [testing]);
  const start = (index = 0) => set({ index, outputs: [] });
  const end = () => set(undefined);
  if (!test) return { start, end };
  const { row } = fixtures[test.index];
  const { nodes, graph } = checkGraph(definition);
  const decision = follow(nodes, graph.entry, row);
  const { outputs } = test;
  const a = agents[outputs.length];
  const blocked = decision.status !== "review";
  const current = blocked ? "ingest_gate" : (a?.id ?? "review");
  const events: RecordEvent[] = [];
  function emit(node: string, type: string, status?: string) {
    events.push({ node, type, status, ts: 0, seq: events.length + 1 });
  }
  if (blocked) emit("ingest_gate", "stop", "stopped");
  else {
    emit("ingest_gate", "state");
    for (const finished of agents.slice(0, outputs.length))
      emit(finished.id, "state");
    if (a) emit(a.id, "pause");
    else {
      emit("note", "state");
      emit("review", "approval");
    }
  }
  const panel = (
    <aside className="ac-sample">
      <button className="quiet ac-close" aria-label="Exit test" onClick={end}>
        <X />
      </button>
      <div className="ac-fields" key={test.index + current}>
        <div className="line">
          <small>Test with fictional data</small>
        </div>
        <select
          aria-label="Test record"
          value={test.index}
          onChange={(e) => start(Number(e.target.value))}
        >
          {fixtures.map(({ label }, i) => (
            <option key={i} value={i}>
              {label}
            </option>
          ))}
        </select>
        <p>
          {row.company} · {row.id}
        </p>
        {blocked ? (
          <>
            <h2>Stopped before agents</h2>
            <strong>
              {evidenceKeys.find((r) => r.id === decision.reason)?.reason ??
                "Draft check"}
            </strong>
            <p>{decision.next}</p>
          </>
        ) : a ? (
          <>
            <h2>{a.name}</h2>
            <p>{a.purpose}</p>
            {outputs.length > 0 && (
              <section className="ac-note">
                <strong>{outputs.at(-1)!.field}</strong>
                <p>{outputs.at(-1)!.value}</p>
              </section>
            )}
            <h4>Available tools</h4>
            {a.tools.length === 0 && (
              <p>
                This agent only receives the company name, its purpose and any
                previous result.
              </p>
            )}
            {a.tools.map((id) => (
              <details key={id}>
                <summary>{toolLabels[id]}</summary>
                {Object.entries(projections(row)[id].read()).map(([k, v]) => (
                  <div className="ac-pair" key={k}>
                    <small>{k === "observedAt" ? "Checked" : k}</small>
                    <span>{v}</span>
                  </div>
                ))}
              </details>
            ))}
            <SampleResult
              example={
                a.tools.length
                  ? a.tools
                      .map((id) =>
                        Object.entries(projections(row)[id].read())
                          .filter(([k]) => k !== "observedAt")
                          .map(([, v]) => v)
                          .join(" · "),
                      )
                      .join("\n")
                  : (outputs.at(-1)?.value ?? row.company)
              }
              label={a.output}
              next={agents[outputs.length + 1]?.name ?? "Prepare draft"}
              pass={(value) =>
                set({
                  ...test,
                  outputs: [...outputs, { field: a.output, value }],
                })
              }
            />
          </>
        ) : (
          <>
            <h2>Review by hand</h2>
            <p>
              Draft for {row.owner}. The template uses the company record. Your
              sample notes stay alongside the draft.
            </p>
            <section className="ac-note">
              <strong>{decision.draft!.subject}</strong>
              <p>{decision.draft!.body}</p>
            </section>
            {outputs.map((r) => (
              <div key={r.field}>
                <h4>{r.field}</h4>
                <p>{r.value}</p>
              </div>
            ))}
            <p>Nothing was sent. Test results are discarded when you exit.</p>
          </>
        )}
      </div>
      <div className="ac-save line">
        <button className="quiet" onClick={() => start(test.index)}>
          <RotateCcw />
          Restart
        </button>
        <button className="push" onClick={end}>
          Back to editing
        </button>
      </div>
    </aside>
  );
  return { start, end, panel, events, current };
}
function SampleResult({
  example,
  label,
  next,
  pass,
}: {
  example: string;
  label: string;
  next: string;
  pass: (value: string) => void;
}) {
  const [value, set] = useState("");
  return (
    <>
      <label>
        Sample output · {label}
        <textarea
          aria-label="Sample output"
          rows={3}
          placeholder="Enter a sample result to pass on"
          value={value}
          onChange={(e) => set(e.target.value)}
          maxLength={2000}
        />
      </label>
      <div className="line">
        <button
          disabled={!!value.trim()}
          className="quiet"
          onClick={() => set(example)}
        >
          Fill from input
        </button>
        <small>Or write a sample answer</small>
      </div>
      <p>No model is called during this test.</p>
      <button
        className="primary"
        disabled={!value.trim()}
        onClick={() => pass(value.trim())}
      >
        Pass to {next}
        <ArrowRight />
      </button>
    </>
  );
}

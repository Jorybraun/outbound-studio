import { useState, useEffect, useRef } from "react";
import { Check, Plus, X } from "lucide-react";
import { chain, positions, start, toGraph, type Layout } from "./chain";
import type { Graph } from "./contract";

export type Saved = { graph: Graph; layout: Layout };
export type Library = { current: number; flows: Saved[] };
export const initial = (): Library => ({
  current: 0,
  flows: [{ graph: start(), layout: {} }],
});
export function restore(raw: string): Library {
  const data = JSON.parse(raw);
  const list = data.flows ?? [data],
    current = data.current ?? 0;
  if (!Array.isArray(list) || !Number.isInteger(current) || !list[current])
    throw Error("Invalid saved library.");
  return {
    current,
    flows: list.map((item) => ({
      graph: chain(item.graph).graph,
      layout: positions.catch({}).parse(item.layout),
    })),
  };
}

export function Workflows({
  library,
  open,
  create,
  close,
}: {
  library: Library;
  open: (index: number) => void;
  create: (item: Saved) => void;
  close: () => void;
}) {
  const [name, set] = useState(""),
    [copy, clone] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const current = library.flows[library.current];
  const duplicate = library.flows.some(
    (f) => f.graph.name.toLowerCase() === name.trim().toLowerCase(),
  );
  return (
    <dialog
      ref={ref}
      className="ac-file ac-library"
      onCancel={close}
      aria-label="Local workflows"
    >
      <div className="line">
        <strong>Workflows</strong>
        <button
          className="quiet push"
          aria-label="Close workflows"
          onClick={close}
        >
          <X />
        </button>
      </div>
      <p>Saved in this browser. Use File to take a copy with you.</p>
      <section>
        {library.flows.map(({ graph }, i) => {
          const count = graph.nodes.filter((n) => n.kind === "agent").length;
          return (
            <button className="quiet" key={i} onClick={() => open(i)}>
              <span>{graph.name}</span>
              <small className="push">
                {count} {count === 1 ? "agent" : "agents"}
              </small>
              {i === library.current && <Check />}
            </button>
          );
        })}
      </section>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || duplicate) return;
          const graph = copy
            ? { ...current.graph, name: name.trim() }
            : toGraph(name, [], chain(start()).note);
          create({ graph, layout: copy ? current.layout : {} });
        }}
      >
        <h4>New workflow</h4>
        <input
          type="text"
          aria-label="Workflow name"
          placeholder="Give your workflow a name"
          value={name}
          maxLength={80}
          onChange={(e) => set(e.target.value)}
        />
        {duplicate && <p role="alert">A workflow already uses this name.</p>}
        <label className="ac-permission">
          <input
            type="checkbox"
            checked={copy}
            onChange={(e) => clone(e.target.checked)}
          />
          Copy current agents and draft
        </label>
        <p>Every workflow checks eligibility and ends in manual review.</p>
        <button className="primary" disabled={duplicate || !name.trim()}>
          <Plus />
          Create workflow
        </button>
      </form>
    </dialog>
  );
}

import { useEffect, useMemo, useState } from "react";
import {
  Background,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  MarkerType,
  useReactFlow,
  useNodesState,
  Node,
  NodeProps,
  Edge,
  Panel,
  BackgroundVariant,
} from "@xyflow/react";
import {
  Minus,
  Plus,
  Scan,
  LockKeyhole,
  CircleStop,
  Bot,
  ChevronRight,
} from "lucide-react";
import { icons, pretty, RecordEvent, stats, Step } from "./types";

type Data = {
  n: Step;
  index: number;
  active: boolean;
  events: RecordEvent[];
  now: number;
  company: string;
  reversed: boolean;
};
type Card = Node<Data, "step" | "stop">;
function StepCard({ data }: NodeProps<Card>) {
  return <CardBody d={data} />;
}
function CardBody({ d, mobile = false }: { d: Data; mobile?: boolean }) {
  const { n, index, active, events, now, company, reversed } = d;
  const Icon = icons[n.op];
  const { status, elapsed, tool, tokens, balance } = stats(events, now);
  const running = status === "running";
  return (
    <section
      className={"node " + (active ? "selected " : "") + status}
      data-step={n.id}
      aria-label={n.name}
    >
      {!mobile && (
        <>
          <Handle
            id="in"
            position={reversed ? Position.Right : Position.Left}
            type="target"
          />
          <Handle
            id="out"
            position={reversed ? Position.Left : Position.Right}
            type="source"
          />
          <Handle id="up" position={Position.Top} type="target" />
          <Handle id="down" position={Position.Bottom} type="source" />
        </>
      )}
      <div className="line top">
        <span className="num">{String(index + 1).padStart(2, "0")}</span>
        <span>{pretty(n.kind)}</span>
        <span className="push status">
          <i />
          {pretty(status)}
        </span>
      </div>
      <div className="line nodename">
        <span className="iconbox">
          <Icon size={19} />
        </span>
        {n.name}
      </div>
      <div className="line tools">
        {running && tool ? (
          <span className="pill working">{tool}</span>
        ) : (
          n.tools.slice(0, 2).map((t) => (
            <span className="pill" key={t}>
              {t}
            </span>
          ))
        )}
        {!running && n.tools.length > 2 && <small>+{n.tools.length - 2}</small>}
      </div>
      <div className="line nodefoot">
        {elapsed ? (
          <>
            <span className="leadtag">{company}</span>
            <span className="push">
              {elapsed} · {balance != null ? balance + " cr" : tokens + " tok"}{" "}
              · $0
            </span>
          </>
        ) : (
          <>
            <span>
              {n.kind === "agent" ? (
                <Bot size={13} />
              ) : (
                <LockKeyhole size={12} />
              )}
            </span>
            <span>
              {n.kind === "agent"
                ? n.model
                : n.op === "send"
                  ? "Draft only"
                  : n.kind === "human_gate"
                    ? "Approval required"
                    : "Local function"}
            </span>
            <ChevronRight className="push" size={13} />
          </>
        )}
      </div>
    </section>
  );
}
function StopNode({ data }: NodeProps<Card>) {
  return (
    <div
      className={
        "stopnode " +
        (data.events.some((e) => e.type === "stop") ? "fired" : "")
      }
    >
      <Handle type="target" position={Position.Top} />
      <CircleStop size={14} />
      Stop / suppress
    </div>
  );
}
const nodeTypes = { step: StepCard, stop: StopNode };
type Props = {
  steps: Step[];
  events: RecordEvent[];
  selected: string;
  company: string;
  now: number;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  locked: boolean;
  dark: boolean;
  sidebar: boolean;
  rowBreak?: number;
};
const payloads = {
  signal: "GateResult",
  enrich: "OwnerCandidate",
  research: "TeamEvidence",
  draft: "DraftPacket",
  review: "ReviewDecision",
  send: "OutcomeEvent",
  note: "TeamEvidence",
};
function Board(p: Props) {
  const instance = useReactFlow();
  const [zoom, setZoom] = useState(1);
  const [nodes, setNodes, onNodesChange] = useNodesState<Card>([]);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const steps = p.steps;
  const lower = p.rowBreak ?? steps.length - 3;
  useEffect(() => {
    if (!box) return;
    let timer: number;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(
        () => instance.fitView({ padding: 0.16, maxZoom: 1.17, duration: 180 }),
        100,
      );
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [box, instance, steps.length]);
  useEffect(() => {
    setNodes((current) => {
      const next = steps.map((n, index): Card => {
        const old = current.find((c) => c.id === n.id);
        return {
          ...old,
          id: n.id,
          type: "step",
          position: old?.dragging ? old.position : { x: n.x, y: n.y },
          data: {
            n,
            index,
            active: n.id === p.selected,
            events: p.events.filter((e) => e.node === n.id),
            company: p.company,
            now: p.now,
            reversed: index >= lower,
          },
        };
      });
      const first = steps[0];
      next.push({
        id: "halt",
        position: { x: first.x + 40, y: first.y + 194 },
        type: "stop",
        draggable: false,
        selectable: false,
        data: { ...next[0].data, events: p.events },
      });
      return next;
    });
  }, [steps, p.events, p.company, p.selected, p.now, lower, setNodes]);
  const edges = useMemo(() => {
    const list: Edge[] = steps.slice(1).map((n, i) => {
      const from = steps[i],
        turn = i === lower - 1;
      const done = p.events.some(
        (e) => e.type === "state" && e.node === from.id,
      );
      const skipped = p.events.some(
        (e) => e.type === "skip" && e.node === n.id,
      );
      const moving =
        done &&
        !skipped &&
        !p.events.some((e) => e.type === "state" && e.node === n.id);
      return {
        id: from.id + ":" + n.id,
        source: from.id,
        target: n.id,
        sourceHandle: turn ? "down" : "out",
        targetHandle: turn ? "up" : "in",
        type: "smoothstep",
        animated: moving,
        label:
          n.when !== "always"
            ? pretty(n.when)
            : from.outputLabel && !turn && from.outputLabel.length > 17
              ? from.outputLabel.slice(0, 16) + "…"
              : (from.outputLabel ?? payloads[from.op]),
        labelStyle: {
          fontSize: 10,
          fontFamily: "var(--mono)",
          fill: done ? "var(--ink)" : "var(--muted)",
        },
        labelBgPadding: [3, 2],
        labelBgStyle: { fill: "var(--paper)" },
        style: {
          strokeDasharray: n.when !== "always" ? "4 3" : undefined,
          stroke: done ? "var(--ink)" : "var(--edge)",
          strokeWidth: done ? 1.8 : 1.3,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: done ? "var(--ink)" : "var(--edge)",
          width: 13,
          height: 13,
        },
      };
    });
    steps.forEach((n, i) => {
      if (n.when === "always") return;
      const destination = steps
        .slice(i + 1)
        .find(
          (t) => !p.events.some((e) => e.node === t.id && e.type === "skip"),
        );
      if (!destination) return;
      const used = p.events.some((e) => e.node === n.id && e.type === "skip");
      list.push({
        id: "skip-" + n.id,
        source: steps[i - 1].id,
        target: destination.id,
        sourceHandle: "down",
        targetHandle: "up",
        type: "smoothstep",
        label: "Else",
        animated:
          used &&
          !p.events.some(
            (e) => e.node === destination.id && e.type === "state",
          ),
        style: {
          stroke: used ? "var(--ink)" : "var(--edge)",
          strokeDasharray: "4 3",
        },
        labelStyle: { fontSize: 11, fill: "var(--muted)" },
        labelBgStyle: { fill: "var(--paper)" },
      });
    });
    list.push({
      id: "held",
      source: steps[0].id,
      target: "halt",
      sourceHandle: "down",
      style: { stroke: "var(--edge)", strokeDasharray: "4 3" },
    });
    return list;
  }, [steps, p.events, lower]);
  return (
    <div className="graph" ref={setBox}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_, n) => p.onSelect(n.id === "halt" ? steps[0].id : n.id)}
        onNodeDragStop={(_, n) =>
          p.onMove(n.id, Math.round(n.position.x), Math.round(n.position.y))
        }
        onMove={(_, v) => setZoom(v.zoom)}
        nodesDraggable={!p.locked}
        nodesConnectable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.16, maxZoom: 1.17 }}
        minZoom={0.18}
        maxZoom={2}
        colorMode={p.dark ? "dark" : "light"}
      >
        <Background
          color="var(--dot)"
          gap={19}
          size={1.05}
          variant={BackgroundVariant.Dots}
        />
        <Panel position="bottom-left" className="line zoom">
          <button title="Zoom out" onClick={() => instance.zoomOut()}>
            <Minus />
          </button>
          <button title="Actual size" onClick={() => instance.zoomTo(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button title="Zoom in" onClick={() => instance.zoomIn()}>
            <Plus />
          </button>
          <button
            title="Fit workflow"
            onClick={() => instance.fitView({ padding: 0.16, duration: 200 })}
          >
            <Scan />
          </button>
        </Panel>
      </ReactFlow>
    </div>
  );
}
export function Graph(p: Props) {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const q = matchMedia("(max-width:650px)");
    const update = () => setMobile(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  const current = p.events.at(-1)?.node;
  useEffect(() => {
    if (mobile && current && !p.sidebar)
      document
        .querySelector('[data-step="' + current + '"]')
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [current, mobile, p.sidebar]);
  if (mobile)
    return (
      <div className="mobilegraph">
        {p.steps.map((n, index) => (
          <div key={n.id}>
            <div
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") p.onSelect(n.id);
              }}
              onClick={() => p.onSelect(n.id)}
            >
              <CardBody
                mobile
                d={{
                  n,
                  index,
                  active: p.selected === n.id,
                  company: p.company,
                  now: p.now,
                  events: p.events.filter((e) => e.node === n.id),
                  reversed: false,
                }}
              />
            </div>
            <div className="micro connector">
              {index === 0 ? "Stop / suppress   ·   " : ""}↓{" "}
              {n.outputLabel ?? payloads[n.op]}
            </div>
          </div>
        ))}
      </div>
    );
  return (
    <ReactFlowProvider>
      <Board {...p} />
    </ReactFlowProvider>
  );
}

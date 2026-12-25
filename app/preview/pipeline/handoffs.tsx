import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { type Report } from "./tools";
import { fmt, type Slice } from "./funnel";
import "./handoffs.css";

// A company has one terminal destination but can cross several stage boundaries.
const destinations = [
  { name: "Hold", color: "#a54e32" },
  { name: "Research", color: "#6256c7" },
  { name: "Outside scope", color: "#646979" },
  { name: "Waiting", color: "#a97714" },
  { name: "Passed", color: "#29745f" },
];
function trigger(text: string, action: () => void) {
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": text,
    onClick: action,
    onKeyDown: (event: KeyboardEvent<SVGGElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        action();
      }
    },
  };
}
function wrap(s: string) {
  const words = s.split(" ");
  const lines: string[] = [];
  for (const word of words) {
    if (!lines.length || lines.at(-1)!.length + word.length > 12)
      lines.push(word);
    else lines[lines.length - 1] += " " + word;
  }
  return lines
    .slice(0, 2)
    .map((line, i) =>
      line.length > 13 || (i === 1 && lines.length > 2)
        ? line.slice(0, 11) + "…"
        : line,
    );
}
function layout(n: number) {
  if (n === 7)
    return [
      [151, 200],
      [493, 213],
      [829, 201],
      [691, 434],
      [319, 419],
      [151, 630],
      [513, 629],
    ];
  const cols = n <= 4 ? 2 : 3;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = row % 2 === 0 ? i % cols : cols - 1 - (i % cols);
    return [((col + 0.5) * 980) / cols, 210 + row * 255];
  });
}
export function Handoffs({
  report,
  open,
}: {
  report: Report;
  open: (s: Slice) => void;
}) {
  const { stages, complete, rows, stops, source } = report;
  const [selected, pick] = useState(
    stages.reduce((m, s, i) => (s.lost > stages[m].lost ? i : m), 0),
  );
  const stage = stages[selected];
  const labels = destinations.map((d) => ({
    ...d,
    count:
      d.name === "Passed"
        ? complete
        : Array.from(stops.values()).filter((s) => s.rule.verdict === d.name)
            .length,
  }));
  const positions = layout(stages.length);
  const height = positions.at(-1)![1] + 140;
  const indicator = useRef<HTMLElement>(null);
  const nodes = stages.map(({ entered, passed, name, stopped }, i) => {
    const [x, y] = positions[i],
      radius = 37 + 34 * Math.sqrt(entered / rows.length);
    const exits = Array.from(stopped, ([rule, items]) => ({
      id: rule.id,
      name: rule.reason,
      count: items.length,
      status: rule.verdict as string,
    }));
    if (i === stages.length - 1 && complete)
      exits.push({
        id: "passed",
        name: "Passed all stages",
        count: complete,
        status: "Passed",
      });
    const dots = exits.map((exit, k) => {
      const a =
        -Math.PI / 2 +
        (k * 2 * Math.PI) / Math.max(1, exits.length) +
        (i % 2 ? 0.44 : -0.38);
      const r = Math.min(
        26,
        11 + Math.sqrt(exit.count / rows.length) * 32,
        Math.max(
          8,
          (radius + 38) * Math.sin(Math.PI / Math.max(exits.length, 2)) - 3,
        ),
      );
      const distance = radius + 33;
      return {
        ...exit,
        r,
        x: x + Math.cos(a) * distance,
        y: y + Math.sin(a) * distance,
        group: labels.findIndex((d) => d.name === exit.status),
      };
    });
    return { x, y, radius, entered, passed: passed.length, name, dots };
  });
  return (
    <div className="pf-grid">
      <section className="hm-chart">
        <div className="pf-intro">
          <div>
            <h1>Workflow handoffs</h1>
            <p>
              {fmt(rows.length)} {source.unit} · {stages.length} stages ·{" "}
              {fmt(stages.slice(1).reduce((sum, s) => sum + s.entered, 0))}{" "}
              transfers
            </p>
          </div>
        </div>
        <div
          className="hm-scroll"
          role="region"
          aria-label="Handoff diagram"
          tabIndex={0}
        >
          <svg
            className="hm-map"
            viewBox={"0 0 980 " + height}
            aria-label="Stage arrivals, handoffs and final destinations"
          >
            {nodes.map((node, i) => (
              <g key={i}>
                {node.dots.map((d) => {
                  const count = Math.max(
                    1,
                    Math.min(24, Math.ceil((d.count / rows.length) * 125)),
                  );
                  return (
                    <g key={d.id}>
                      {Array.from({ length: count }, (_, j) => {
                        const x =
                          196 * d.group + 98 + ((j + 0.5) / count - 0.5) * 151;
                        return (
                          <path
                            key={j}
                            fill="none"
                            stroke={labels[d.group].color}
                            strokeWidth={1.3}
                            opacity={selected === i ? 0.56 : 0.19}
                            d={`M${x},57 C ${x},${d.y * 0.65} ${d.x + (j - count / 2) * 3},${d.y * 0.45} ${d.x},${d.y}`}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </g>
            ))}
            {nodes.slice(0, -1).map(({ x, y, passed }, i) => {
              const next = nodes[i + 1],
                mx = (x + next.x) / 2,
                my = (y + next.y) / 2,
                angle = (Math.atan2(next.y - y, next.x - x) * 180) / Math.PI;
              return (
                <g
                  key={i}
                  className="hm-edge"
                  {...trigger(fmt(passed) + " passed to " + next.name, () =>
                    open({ kind: "through", stage: i }),
                  )}
                >
                  <path
                    d={`M${x},${y} L${next.x},${next.y}`}
                    stroke="transparent"
                    strokeWidth={34}
                  />
                  <path
                    d={`M${x},${y} L${next.x},${next.y}`}
                    stroke="var(--focus)"
                    strokeOpacity={passed ? 0.64 : 0.18}
                    strokeDasharray={passed ? undefined : "3 5"}
                    strokeWidth={1 + Math.sqrt(passed / rows.length) * 5}
                  />
                  <g transform={`translate(${mx},${my}) rotate(${angle})`}>
                    <circle r={13} fill="var(--paper)" stroke="var(--edge)" />
                    <path
                      d="M-5,-5 L3,0 L-5,5"
                      fill="none"
                      stroke="var(--ink)"
                      strokeWidth={2}
                    />
                  </g>
                  <title>
                    {fmt(passed)} passed to {next.name}
                  </title>
                </g>
              );
            })}
            {labels.map(({ name, color, count }, j) => (
              <g
                className="hm-group"
                key={name}
                {...trigger(name + " · " + fmt(count), () =>
                  open({ kind: "all", stage: -1, status: name }),
                )}
              >
                <rect
                  x={j * 196 + 5}
                  y="4"
                  width="186"
                  height="54"
                  rx="7"
                  fill={color}
                />
                <text x={j * 196 + 17} y="25">
                  {name}
                </text>
                <text x={j * 196 + 17} y="47" fontWeight="600">
                  {fmt(count)}
                </text>
              </g>
            ))}
            {nodes.map(({ x, y, radius, name, entered, dots }, i) => {
              const lines = wrap(name);
              return (
                <g key={i}>
                  {dots.map((d) => (
                    <line
                      key={d.id}
                      x1={x}
                      y1={y}
                      x2={d.x}
                      y2={d.y}
                      stroke={labels[d.group].color}
                      strokeWidth={2}
                    />
                  ))}
                  <g
                    className="hm-stage"
                    aria-pressed={selected === i}
                    {...trigger(
                      name + " · " + fmt(entered) + " entered",
                      () => {
                        pick(i);
                        if (matchMedia("(max-width:960px)").matches)
                          indicator.current?.scrollIntoView({ block: "start" });
                      },
                    )}
                  >
                    {selected === i && (
                      <circle
                        cx={x}
                        cy={y}
                        r={radius + 5}
                        fill="none"
                        stroke="var(--green)"
                        strokeWidth="3"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={radius}
                      fill={selected === i ? "#275449" : "#28283b"}
                      stroke="var(--paper)"
                      strokeWidth={3}
                    />
                    <g
                      transform={`translate(${x},${y}) scale(${Math.min(1, radius / 64)})`}
                      textAnchor="middle"
                    >
                      <text y={-26} className="hm-num">
                        {String(i + 1).padStart(2, "0")}
                      </text>
                      {lines.map((line, k) => (
                        <text
                          key={k}
                          y={-3 + k * 18 + (2 - lines.length) * 6}
                          fontWeight="600"
                        >
                          {line}
                        </text>
                      ))}
                      <text y={36} className="hm-count">
                        {fmt(entered)}
                      </text>
                    </g>
                    <title>
                      {name} · {fmt(entered)} entered
                    </title>
                  </g>
                  {dots.map((d) => (
                    <g
                      className="hm-exit"
                      key={d.id}
                      {...trigger(d.name + " · " + fmt(d.count), () =>
                        open({
                          kind: d.id === "passed" ? "through" : "out",
                          stage: i,
                          reason: d.id,
                        }),
                      )}
                    >
                      <circle
                        cx={d.x}
                        cy={d.y}
                        r={d.r}
                        fill={labels[d.group].color}
                        stroke="var(--paper)"
                        strokeWidth={2}
                      />
                      <text
                        textAnchor="middle"
                        x={d.x}
                        y={d.y + 4}
                        style={{ fontSize: Math.min(13, d.r * 0.68) }}
                      >
                        {fmt(d.count)}
                      </text>
                      <title>
                        {d.name} · {fmt(d.count)}
                      </title>
                    </g>
                  ))}
                </g>
              );
            })}
          </svg>
        </div>
        <p className="pf-note">
          Large circles show arrivals. Arrows move records between stages.
          Colored circles group the reasons records left the pipeline.
        </p>
      </section>
      <section ref={indicator} className="pf-side">
        <small>Selected stage · {String(selected + 1).padStart(2, "0")}</small>
        <h2>{stage.name}</h2>
        <p>
          {fmt(stage.entered)} entered · {fmt(stage.lost)} stopped here
        </p>
        <button
          className="pf-reason"
          disabled={!stage.passed.length}
          onClick={() => open({ stage: selected, kind: "through" })}
        >
          <span>
            {stages[selected + 1]?.name ?? "Passed all stages"}
            <small>
              {selected + 1 === stages.length ? "Completed" : "Next stage"}
            </small>
          </span>
          <b>{fmt(stage.passed.length)}</b>
          <ArrowRight />
        </button>
        <h4>Where work stopped</h4>
        {stage.lost === 0 && <p>No stops at this stage.</p>}
        {Array.from(stage.stopped, ([r, records]) => (
          <button
            key={r.id}
            className="pf-reason"
            onClick={() => open({ stage: selected, kind: "out", reason: r.id })}
          >
            <i
              style={{
                background: labels.find((d) => d.name === r.verdict)!.color,
              }}
            />
            <span>
              {r.reason}
              <small>{r.verdict}</small>
            </span>
            <b>{fmt(records.length)}</b>
            <ChevronRight />
          </button>
        ))}
        <p>
          Each record ends in one group at the top. Choose a group, arrow or
          reason to open its data sheet. A record can cross multiple arrows.
        </p>
      </section>
    </div>
  );
}

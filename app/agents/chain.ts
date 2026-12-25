import { z } from "zod";
import {
  checkGraph,
  control,
  evidenceKeys,
  specialistSchema,
  type Graph,
  type Specialist,
  toolLabels,
} from "./contract";
import type { Step } from "../types";

export function makeAgent(): Specialist {
  return {
    id: "agent_" + crypto.randomUUID(),
    kind: "agent",
    name: "",
    purpose: "",
    tools: [],
    model: "workspace/default",
    output: "",
    next: "note",
  };
}
export function toGraph(
  name: string,
  agents: Specialist[],
  note: Extract<Graph["nodes"][number], { kind: "draft" }>,
): Graph {
  if (agents.length > 10) throw Error("This canvas supports up to ten agents.");
  if (
    new Set(agents.map((a) => a.output.trim().toLowerCase())).size !==
    agents.length
  )
    throw Error("Choose a distinct output name for each agent.");
  const nodes: Graph["nodes"] = [
    {
      id: "ingest_gate",
      kind: "check",
      rules: evidenceKeys.map((r) => r.id),
      pass: agents[0]?.id ?? "note",
      fail: "stop",
    },
    ...agents.map((a, i) => ({ ...a, next: agents[i + 1]?.id ?? "note" })),
    { ...note, id: "note", next: "review" },
    { id: "review", kind: "review" },
    { id: "stop", kind: "stop" },
  ];
  return checkGraph({
    format: "studio.outbound/v1",
    name,
    entry: "ingest_gate",
    nodes,
  }).graph;
}
export function chain(input: unknown) {
  const { graph, nodes } = checkGraph(input);
  const gate = nodes.get(graph.entry);
  if (
    gate?.kind !== "check" ||
    gate.rules.length !== evidenceKeys.length ||
    gate.id !== "ingest_gate"
  )
    throw Error(
      "The editor requires a single preflight check and one chain of agents.",
    );
  const agents: Specialist[] = [];
  let cursor = nodes.get(gate.pass);
  while (cursor?.kind === "agent") {
    if (cursor.id === "halt") throw Error("The halt ID is reserved.");
    agents.push(cursor);
    cursor = nodes.get(cursor.next);
  }
  if (
    cursor?.kind !== "draft" ||
    cursor.id !== "note" ||
    cursor.next !== "review" ||
    gate.fail !== "stop"
  )
    throw Error(
      "This canvas edits linear agent chains. Keep branched experiments in the runtime.",
    );
  const rebuilt = toGraph(graph.name, agents, cursor);
  if (rebuilt.nodes.length !== nodes.size)
    throw Error("Unsupported graph shape.");
  return { graph: rebuilt, agents, note: cursor };
}
export const positions = z.record(
  z.string(),
  z.strictObject({
    x: z.number().finite().min(-10000).max(10000),
    y: z.number().finite().min(-10000).max(10000),
  }),
);
export type Layout = z.infer<typeof positions>;
export const storageKey = "studio.agent-canvas.v1";
export function start() {
  const note = control.nodes.find((n) => n.kind === "draft")!;
  return toGraph(
    "Hiring research",
    [
      specialistSchema.parse({
        kind: "agent",
        id: "read_role",
        name: "Read the role",
        model: "workspace/default",
        purpose:
          "Identify what the engineer would build for customers. Cite the role evidence and flag missing details.",
        tools: ["role_source"],
        output: "Role brief",
        next: "map_team",
      }),
      specialistSchema.parse({
        kind: "agent",
        id: "map_team",
        name: "Map the team",
        model: "workspace/default",
        purpose:
          "Use the role brief and evidence to identify the team responsible for hiring. Call out any uncertainty about the owner.",
        tools: ["team_owner", "company_profile"],
        output: "Team brief",
        next: "compose",
      }),
      specialistSchema.parse({
        kind: "agent",
        id: "compose",
        name: "Find a talking point",
        model: "workspace/default",
        purpose:
          "Choose one verified detail from the team brief that could be used in a short introduction. Return only the detail and source.",
        tools: ["role_source"],
        output: "Talking point",
        next: "note",
      }),
    ],
    note,
  );
}
export function cards(agents: Specialist[], layout: Layout): Step[] {
  const count = agents.length + 3,
    split = Math.ceil(count / 2);
  const setup: Partial<Step>[] = [
    {
      id: "ingest_gate",
      op: "signal",
      name: "Check eligibility",
      tools: ["Holds", "Evidence"],
      outputLabel: "Eligible company",
    },
    ...agents.map((a) => ({
      id: a.id,
      op: "research" as const,
      name: a.name,
      model: a.model === "workspace/default" ? "Workspace model" : a.model,
      kind: "agent",
      prompt: a.purpose,
      tools: a.tools.length ? a.tools.map((t) => toolLabels[t]) : ["No tools"],
      outputLabel: a.output,
    })),
    {
      id: "note",
      op: "draft",
      name: "Prepare draft",
      tools: ["Draft only"],
      outputLabel: "Draft",
    },
    {
      id: "review",
      op: "review",
      name: "Review by hand",
      kind: "human_gate",
      tools: ["Approval required"],
      outputLabel: "Review",
    },
  ];
  return setup.map(
    (d, i) =>
      ({
        kind: "function",
        model: "",
        prompt: "",
        prompt_ver: 1,
        when: "always",
        input_schema: {},
        output_schema: {},
        attempts: 1,
        budget_usd: 0,
        ...d,
        x: layout[d.id!]?.x ?? (i < split ? i : split - 1 - (i - split)) * 360,
        y: layout[d.id!]?.y ?? (i < split ? 0 : 308),
      }) as Step,
  );
}

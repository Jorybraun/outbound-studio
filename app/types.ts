import { AgrexEvent } from "@ppazosp/agrex";
import {
  ScanLine,
  ContactRound,
  ScanSearch,
  PenLine,
  ClipboardCheck,
  Files,
  ListFilter,
} from "lucide-react";

export const icons = {
  signal: ScanLine,
  enrich: ContactRound,
  research: ScanSearch,
  draft: PenLine,
  review: ClipboardCheck,
  send: Files,
  note: ListFilter,
};
export type Step = {
  id: string;
  op: keyof typeof icons;
  name: string;
  kind: string;
  model: string;
  prompt: string;
  prompt_ver: number;
  tools: string[];
  when: string;
  outputLabel?: string;
  input_schema: object;
  output_schema: object;
  attempts: number;
  budget_usd: number;
  x: number;
  y: number;
};
export type System = {
  workspace_id: string;
  name: string;
  revision: number;
  nodes: Step[];
};
export type Directory = {
  systems: System[];
  leads: { company: string; person: string; bucket: string }[];
  models: string[];
  tools: Record<string, string[]>;
  locked: Record<string, string[]>;
};
export type Packet = { subject: string; email: string; dm: string };
export type RecordEvent = AgrexEvent & {
  node: string;
  seq: number;
  status?: string;
  tool?: string;
  message?: string;
  result?: unknown;
  args?: unknown;
  chunk?: string;
  tokens?: number;
  credits?: number;
  patch?: {
    type: string;
    draft?: Packet;
    recipient?: string;
    linkedin?: boolean;
  };
  packet?: Packet;
  owner?: { person: string };
  channels?: { email: string; linkedin: string };
  issues?: { field: string; note: string }[];
  instruction?: string;
  evidence?: object;
  suppressed?: boolean;
};
export type Session = {
  id: string;
  ts: number;
  company: string;
  status: string;
};
export type Snapshot = Session & { spec: System; events: RecordEvent[] };
export const terminal = (s: string) => ["done", "dlq", "stopped"].includes(s);
export const pretty = (s: string) =>
  s === "dlq"
    ? "DLQ"
    : s === "waiting_approval"
      ? "Review"
      : s.replaceAll("_", " ");
export const json = (o: unknown) => JSON.stringify(o, null, 2);
export const clock = (ms: number) =>
  ms < 1000 ? Math.max(0, ms) + " ms" : (ms / 1000).toFixed(1) + " s";
export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json", "X-Studio": "1" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || "Could not open Studio.");
  return data;
}
export function stats(events: RecordEvent[], now: number) {
  const first = events.find((e) => e.type === "start");
  const finish = events.findLast((e) =>
    ["state", "error", "stop", "approval"].includes(e.type),
  );
  const last = events.at(-1);
  const status =
    last?.type === "skip"
      ? "skipped"
      : last?.type === "state" || last?.type === "complete"
        ? "done"
        : last?.type === "approval"
          ? "waiting_approval"
          : last?.status === "stopped" || last?.status === "dlq"
            ? last.status
            : last?.type === "pause"
              ? "paused"
              : first
                ? "running"
                : "idle";
  const tool = events
    .filter(
      (e) =>
        e.type === "tool_start" &&
        !events.some(
          (result) =>
            result.seq > e.seq &&
            result.tool === e.tool &&
            ["tool_end", "tool_error"].includes(result.type),
        ),
    )
    .map((e) => e.tool)
    .join(" + ");
  const elapsed = first
    ? clock(
        (status === "running" ? now : finish?.ts || last?.ts || now) - first.ts,
      )
    : "";
  const tokens = events.reduce((sum, e) => sum + (e.tokens || 0), 0);
  const balance = events.findLast((e) => e.credits != null)?.credits;
  return { status, elapsed, tool, tokens, balance };
}

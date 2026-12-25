import { z } from "zod";
import { hiring } from "../preview/pipeline/sources";
import { type Node, evidenceKeys } from "./contract";
const text = z.string().trim().min(1).max(180);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,70}$/);
const signal = z.strictObject({
  status: z.enum(["verified", "blocked", "unknown"]),
  source: z.string().trim().min(1).max(500),
  observedAt: z.iso.datetime(),
});
const known = new Set(evidenceKeys.map((r) => r.id));
// Each check is affirmative. For example hold=verified means suppression was checked and cleared.
export const leadSchema = z
  .strictObject({
    id,
    company: text,
    opening: text,
    segment: text,
    owner: text.optional(),
    evidence: z.record(z.string(), signal),
  })
  .superRefine((row, ctx) => {
    if (Object.keys(row.evidence).some((k) => !known.has(k)))
      ctx.addIssue({ code: "custom", message: "Unregistered evidence check." });
  });
export const cohortSchema = z
  .strictObject({
    format: z.literal("studio.cohort/v1"),
    asOf: z.iso.datetime(),
    rows: z.array(leadSchema).min(1).max(10000),
  })
  .superRefine(({ rows, asOf }, ctx) => {
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      ctx.addIssue({
        code: "custom",
        message: "Keep one company per stable ID.",
      });
    if (
      rows.some((row) =>
        Object.values(row.evidence).some(
          (e) => Date.parse(e.observedAt) > Date.parse(asOf),
        ),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Evidence cannot postdate the snapshot.",
      });
  });
export type Cohort = z.infer<typeof cohortSchema>;
export function examples(): Cohort {
  const asOf = "2026-01-02T00:00:00Z";
  return {
    format: "studio.cohort/v1",
    asOf,
    rows: hiring.rows.map((r) => ({
      id: r.id,
      company: r.name,
      opening: r.values.Opening,
      segment: r.segment,
      owner: r.failed.includes("owner") ? undefined : "Example owner " + r.id,
      evidence: Object.fromEntries(
        evidenceKeys.map((rule) => [
          rule.id,
          {
            status: r.failed.includes(rule.id)
              ? rule.verdict === "Research"
                ? "unknown"
                : "blocked"
              : "verified",
            source: "fixture/" + r.id + "/" + rule.id,
            observedAt: asOf,
          },
        ]),
      ),
    })),
  };
}

export type Decision = {
  id: string;
  path: string[];
  status: "held" | "research" | "excluded" | "review";
  reason: string;
  next: string;
  draft?: { subject: string; body: string };
};
export function follow(
  nodes: Map<string, Node>,
  entry: string,
  row: Cohort["rows"][number],
): Decision {
  const path: string[] = [];
  let cursor = entry;
  let draft: Decision["draft"];
  while (path.length < nodes.size) {
    const n = nodes.get(cursor)!;
    path.push(cursor);
    switch (n.kind) {
      case "check": {
        for (const rule of n.rules) {
          const evidence = row.evidence[rule];
          if (
            evidence?.status === "verified" &&
            (rule !== "owner" || row.owner)
          )
            continue;
          const info = evidenceKeys.find((r) => r.id === rule)!;
          const status =
            info.verdict === "Hold"
              ? "held"
              : evidence?.status === "blocked" &&
                  info.verdict === "Outside scope"
                ? "excluded"
                : "research";
          return {
            id: row.id,
            path: [...path, n.fail],
            status,
            reason: rule,
            next: info.next,
          };
        }
        cursor = n.pass;
        break;
      }
      case "agent":
        cursor = n.next;
        break;
      case "segment":
        cursor = n.segments.includes(row.segment) ? n.match : n.other;
        break;
      case "stop":
        return {
          id: row.id,
          path,
          status: "excluded",
          reason: "segment",
          next: "Outside the chosen audience.",
        };
      case "draft": {
        const fill = (s: string) =>
          s.replace(
            /{{(owner|opening|company)}}/g,
            (_, key: "owner" | "opening" | "company") => row[key] ?? "",
          );
        draft = { subject: fill(n.subject), body: fill(n.body) };
        if (draft.body.split(/\s+/).length > 65 || /[\r\n]/.test(draft.subject))
          return {
            id: row.id,
            path,
            status: "held",
            reason: "copy",
            next: "Revise the draft and keep it under 66 words.",
          };
        cursor = n.next;
        break;
      }
      case "review":
        return {
          id: row.id,
          path,
          draft,
          status: "review",
          reason: "approval",
          next: "Review the owner, sources and exact wording. No message has been sent.",
        };
    }
  }
  throw Error("Traversal exceeded graph size.");
}

export function projections(lead: Cohort["rows"][number]) {
  return {
    role_source: {
      description:
        "Read this company's verified opening and dated posting reference.",
      read: () => ({
        opening: lead.opening,
        source: lead.evidence.live.source,
        observedAt: lead.evidence.live.observedAt,
      }),
    },
    team_owner: {
      description:
        "Read this company's verified hiring owner and dated reference.",
      read: () => ({
        owner: lead.owner,
        source: lead.evidence.owner.source,
        observedAt: lead.evidence.owner.observedAt,
      }),
    },
    company_profile: {
      description: "Read this company's name and audience segment.",
      read: () => ({ company: lead.company, segment: lead.segment }),
    },
  };
}

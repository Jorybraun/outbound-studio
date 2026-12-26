import { emptyPeople, type PeopleSummary } from "../../app/agents/people";
import type { Directory, Request } from "./people";
import { titleKey } from "./factory-policy";
import { z } from "zod";
import { start } from "../../app/agents/chain";
import { assess, digest, evidenceKeys, type Cohort } from "./graph";
import {
  boardSchema,
  parseBoard,
  type Board,
  type BoardRead,
  type Posting,
} from "./board";
import {
  discoverySummary,
  type DiscoverySummary,
} from "../../app/agents/activity";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,70}$/);
const text = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[^\r\n]+$/);
const ref = z
  .url({ protocol: /^https$/ })
  .max(380)
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  });
const at = z.iso.datetime();
const fact = z.strictObject({ source: ref, at });
const permission = fact.extend({ status: z.enum(["clear", "blocked"]) });
const account = z.strictObject({
  id,
  company: text,
  segment: text,
  boards: z.array(boardSchema).min(1).max(5),
});
export const boardKey = (b: Board) => b.provider + "/" + b.board.toLowerCase();
const unique = (values: string[]) => new Set(values).size === values.length;
export const discoverySchema = z
  .strictObject({
    titles: z.array(text).min(1).max(20),
    people: z.literal("directory").optional(),
    targets: z.array(account).min(1).max(10000),
    input: z.discriminatedUnion("mode", [
      z.strictObject({ mode: z.literal("snapshots") }),
      z.strictObject({
        mode: z.literal("public"),
        refreshHours: z.int().min(1).max(168),
        daily: z.int().min(1).max(10000),
        total: z.int().min(1).max(1000000),
      }),
    ]),
  })
  .superRefine((cfg, ctx) => {
    if (
      !unique(cfg.targets.map((t) => t.id.toLowerCase())) ||
      !unique(cfg.targets.flatMap((t) => t.boards.map(boardKey))) ||
      !unique(cfg.targets.map((t) => t.company.toLowerCase()))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Keep one stable account per employer and assign each board once.",
      });
    if (cfg.input.mode === "public" && cfg.input.daily > cfg.input.total)
      ctx.addIssue({
        code: "custom",
        message: "Daily reads exceed total reads.",
      });
  });
export type Discovery = z.infer<typeof discoverySchema>;

const review = z.strictObject({
  posting: z.string().regex(/^[a-f0-9]{64}$/),
  checkedAt: at,
  uk: z.enum(["yes", "no", "unknown"]).optional(),
  customerCodeQuote: z.string().trim().min(24).max(700).optional(),
  team: text.optional(),
  owner: text.optional(),
  proof: z
    .array(fact.extend({ publisher: id }))
    .max(8)
    .optional(),
  route: fact
    .extend({
      recipient: text,
      kind: z.enum(["email", "linkedin"]),
      permitted: z.boolean(),
      direct: z.boolean(),
    })
    .optional(),
  conflict: z.enum(["cleared", "unresolved"]).optional(),
});
export const evidenceSchema = z
  .strictObject({
    format: z.literal("studio.hiring-evidence/v1"),
    accounts: z
      .array(
        z.strictObject({
          id,
          suppression: permission.optional(),
          supplier: permission.optional(),
          reviews: z.array(review).max(100).optional(),
        }),
      )
      .max(10000),
  })
  .refine(
    (v) =>
      unique(v.accounts.map((a) => a.id)) &&
      v.accounts.every((a) => unique((a.reviews ?? []).map((x) => x.posting))),
  );
export type Evidence = z.infer<typeof evidenceSchema>;
type FileAccount = Evidence["accounts"][number];
export type Sample =
  | { at: string; read: BoardRead; postings?: number }
  | { error: "missing" | "failed" | "stale" };
export type Samples = Map<string, Sample>;
export const emptyEvidence: Evidence = {
  format: "studio.hiring-evidence/v1",
  accounts: [],
};

const snapshots = z
  .strictObject({
    format: z.literal("studio.boards/v1"),
    boards: z
      .array(
        boardSchema.extend({
          at: z.unknown().optional(),
          data: z.unknown().optional(),
        }),
      )
      .max(50000),
  })
  .refine((v) => unique(v.boards.map(boardKey)));
export function parseSnapshots(config: Discovery, raw: unknown): Samples {
  const allowed = new Set(
    config.targets.flatMap((t) => t.boards.map(boardKey)),
  );
  const result: Samples = new Map();
  for (const { at, data, ...board } of snapshots.parse(raw).boards) {
    const key = boardKey(board);
    if (!allowed.has(key)) throw Error("Board is outside this registry.");
    try {
      result.set(key, {
        at: z.iso.datetime().parse(at),
        read: parseBoard(board, data),
      });
    } catch {
      result.set(key, { error: "failed" });
    }
  }
  return result;
}

const normalize = (t: string) =>
  t
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function identity(company: string, board: Board, job: Posting) {
  return digest([
    company,
    boardKey(board),
    job.key,
    job.title,
    job.url,
    job.location,
    job.team ?? null,
    job.description,
  ]);
}
const compact = (s: string) => s.trim().replace(/\s+/gu, " ");
// A label used for evidence (team) is deliberately independent of job search.
// Compare the policy with a separate token check. Disagreements never qualify
// a posting, including when a later search term would mask a false match.
const tokens = (value: string) =>
  (
    value
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}+#]+/gu) ?? []
  ).join(" ");
const has = (title: string, term: string) =>
  !!term && (" " + title + " ").includes(" " + term + " ");
export function matchTitle(terms: string[], title: string) {
  const key = titleKey(title),
    reference = tokens(title);
  for (const [index, term] of terms.entries()) {
    const candidate = has(key, titleKey(term));
    const expected = has(reference, tokens(term));
    if (candidate !== expected) return { index: -1, conflict: true };
    if (candidate) return { index, conflict: false };
  }
  return { index: -1, conflict: false };
}
export function titleIndex(terms: string[], title: string) {
  return matchTitle(terms, title).index;
}
export type Match = {
  board: Board;
  job: Posting;
  stamp: string;
  version: string;
  priority: number;
};
type Target = Discovery["targets"][number];
type Row = Cohort["rows"][number];
type Signal = Row["evidence"][string];
const host = (url: string) =>
  new URL(url).hostname.replace(/^www\./, "").replace(/\.$/, "");
function resolveRow(
  target: Target,
  auth: FileAccount | undefined,
  match: Match | undefined,
  now: string,
  good: (at: string) => boolean,
): Row {
  const job = match?.job;
  const proof = auth?.reviews?.find((r) => r.posting === match?.version);
  const checked = proof && good(proof.checkedAt) ? proof : undefined;
  const evidence: Row["evidence"] = {};
  for (const { id } of evidenceKeys)
    evidence[id] = {
      status: "unknown",
      source: "No current evidence",
      observedAt: now,
    };
  function put(
    key: string,
    status: Signal["status"],
    source: string,
    observedAt: string,
  ) {
    evidence[key] = { status, source, observedAt };
  }
  for (const [k, v] of [
    ["hold", auth?.suppression],
    ["policy", auth?.supplier],
  ] as const) {
    // A stale clearance cannot pass. A recorded block never ages into permission.
    if (v?.status === "blocked")
      put(k, "blocked", v.source, v.at <= now ? v.at : now);
    else if (v && good(v.at)) put(k, "verified", v.source, v.at);
  }
  if (match && job) {
    for (const k of ["signal", "fresh", "live", "url"])
      put(k, "verified", job.url, match.stamp);
    // Bind evidence to exact content, even if the board reuses a URL or listing ID.
    put("fresh", "verified", "Posting " + match.version, match.stamp);
    const uk =
      /^(?:remote[ ,(-]*)?(?:(?:london|manchester|bristol|edinburgh|leeds|birmingham|cambridge|oxford|glasgow),? )?(?:uk|united kingdom)(?:\)|[ ,(-]+(?:remote|hybrid|on[ -]?site)\)?)?$/i.test(
        job.location.trim(),
      );
    if (checked?.uk === "no") put("uk", "blocked", job.url, checked.checkedAt);
    else if (uk || checked?.uk === "yes")
      put("uk", "verified", job.url, uk ? match.stamp : checked!.checkedAt);
    if (checked) {
      const time = checked.checkedAt;
      if (
        checked.customerCodeQuote &&
        compact(job.description).includes(compact(checked.customerCodeQuote))
      )
        put("code", "verified", job.url, time);
      if (
        checked.team &&
        (!job.team || normalize(checked.team) === normalize(job.team))
      )
        put("team", "verified", job.url, time);
      const citations = (checked.proof ?? []).filter((p) => good(p.at));
      if (checked.owner && citations.length) {
        const first = citations[0];
        put("owner", "verified", first.source, first.at);
        const second = citations.find(
          (p) =>
            p.publisher.toLowerCase() !== first.publisher.toLowerCase() &&
            host(p.source) !== host(first.source),
        );
        if (second) put("proof", "verified", second.source, second.at);
      }
      const route = checked.route;
      if (
        route &&
        good(route.at) &&
        route.recipient === checked.owner &&
        route.permitted
      ) {
        put("route", "verified", route.source, route.at);
        if (route.direct) put("generic", "verified", route.source, route.at);
      }
      const clear = checked.conflict === "cleared";
      put(
        "conflict",
        clear ? "verified" : "blocked",
        "Review " +
          digest([
            checked.team,
            checked.customerCodeQuote,
            checked.route?.kind,
            citations.map((p) => p.publisher),
          ]),
        time,
      );
    }
  }
  return {
    id: target.id,
    company: target.company,
    opening: job?.title ?? "No matching opening",
    segment: target.segment,
    ...(checked?.owner ? { owner: checked.owner } : {}),
    evidence,
  };
}

export function discover(input: {
  config: Discovery;
  samples: Samples;
  evidence: unknown;
  now: Date;
  maxAgeHours: number;
  guard: (cohort: Cohort) => Cohort;
  directory?: Directory;
}) {
  const { config, samples, now, maxAgeHours } = input;
  const evidence = evidenceSchema.parse(input.evidence);
  const known = new Map(config.targets.map((t) => [t.id, t]));
  const accounts = new Map(evidence.accounts.map((a) => [a.id, a]));
  if (evidence.accounts.some((a) => !known.has(a.id)))
    throw Error("Unknown employer in the evidence register.");
  const summary: DiscoverySummary = {
    boards: 0,
    healthy: 0,
    failed: 0,
    stale: 0,
    missing: 0,
    postings: 0,
    ignored: 0,
    duplicates: 0,
    matching: 0,
    companies: known.size,
    unavailable: 0,
    empty: 0,
    unmatched: 0,
    matched: 0,
    eligible: 0,
    held: 0,
    research: 0,
    excluded: 0,
    reasons: {
      hold: 0,
      policy: 0,
      signal: 0,
      fresh: 0,
      live: 0,
      uk: 0,
      code: 0,
      team: 0,
      owner: 0,
      proof: 0,
      route: 0,
      generic: 0,
      url: 0,
      conflict: 0,
      copy: 0,
      segment: 0,
    },
  };
  const good = (date: string) =>
    Date.parse(date) <= now.getTime() &&
    now.getTime() - Date.parse(date) < maxAgeHours * 3600000;
  const asOf = now.toISOString();
  const rows: Row[] = [];
  const selected = new Map<string, Match>();
  const requests: Request[] = [];
  if (config.people && !input.directory)
    throw Error("Missing private people directory.");
  if (input.directory) summary.people = emptyPeople();
  const results = config.targets.map((target) => {
    const matches: Match[] = [];
    let incomplete = false,
      total = 0;
    const boards = target.boards.map((board) => {
      const key = boardKey(board);
      const sample = samples.get(key);
      summary.boards++;
      if (!sample || "error" in sample || !good(sample.at)) {
        const issue = !sample
          ? "missing"
          : "error" in sample
            ? sample.error
            : "stale";
        summary[issue]++;
        incomplete = true;
        return { board: key, status: issue };
      }
      summary.healthy++;
      const { jobs, duplicates, ignored } = sample.read;
      const listed = sample.postings ?? jobs.length;
      summary.postings += listed;
      summary.duplicates += duplicates;
      summary.ignored += ignored;
      total += listed;
      for (const job of jobs) {
        const { index: priority, conflict } = matchTitle(
          config.titles,
          job.title,
        );
        if (conflict)
          summary.titleConflicts = (summary.titleConflicts ?? 0) + 1;
        if (priority < 0) continue;
        summary.matching++;
        matches.push({
          job,
          board,
          stamp: sample.at,
          priority,
          version: identity(target.id, board, job),
        });
      }
      return { board: key, status: "ok", at: sample.at, postings: listed };
    });
    const auth = accounts.get(target.id);
    const candidates = matches.map((m) => ({
      m,
      row: resolveRow(target, auth, m, asOf, good),
    }));
    // A posting with complete evidence wins. Then prefer the most advanced
    // match, the requested title order and a stable tiebreak independent of feed order.
    const rank = (row: Row) => {
      const i = evidenceKeys.findIndex(
        (e) => row.evidence[e.id].status !== "verified",
      );
      return i < 0 ? evidenceKeys.length : i;
    };
    candidates.sort(
      (a, b) =>
        rank(b.row) - rank(a.row) ||
        a.m.priority - b.m.priority ||
        a.m.version.localeCompare(b.m.version),
    );
    const best = incomplete ? undefined : candidates[0];
    const stage = incomplete
      ? "unavailable"
      : best
        ? "matched"
        : total
          ? "unmatched"
          : "empty";
    summary[stage]++;
    if (best && input.directory) selected.set(target.id, best.m);
    rows.push(best?.row ?? resolveRow(target, auth, undefined, asOf, good));
    return {
      id: target.id,
      company: target.company,
      stage,
      boards,
      selected: best?.m.version,
      roles: matches.map(({ job, board, stamp, version }) => ({
        board: boardKey(board),
        posting: version,
        at: stamp,
        ...job,
      })),
    };
  });
  const cohort: Cohort = { format: "studio.cohort/v1", asOf, rows };
  const safe = input.guard(cohort);
  const owners = new Map<
    string,
    { state: Exclude<keyof PeopleSummary, "checked">; personId?: string }
  >();
  // Only unresolved roles that pass every earlier check are eligible.
  // A human-supplied posting review remains authoritative, even if incomplete.
  if (input.directory && summary.people) {
    for (const [i, row] of safe.rows.entries()) {
      const match = selected.get(row.id),
        account = accounts.get(row.id);
      if (
        !match ||
        !account ||
        account.reviews?.some((r) => r.posting === match.version) ||
        !["hold", "policy", "signal", "fresh", "live", "uk"].every(
          (key) => row.evidence[key].status === "verified",
        )
      )
        continue;
      const linked = input.directory.lookup(account, row.company, match);
      owners.set(row.id, {
        state: linked.state,
        ...(linked.personId ? { personId: linked.personId } : {}),
      });
      summary.people.checked++;
      summary.people[linked.state]++;
      if (linked.request) requests.push(linked.request);
      if (linked.review) {
        const reviewed = resolveRow(
          known.get(row.id)!,
          { ...account, reviews: [linked.review] },
          match,
          asOf,
          good,
        );
        reviewed.evidence.conflict.source =
          "Directory decision " + linked.binding;
        safe.rows[i] = rows[i] = reviewed;
      }
    }
  }
  const { decisions } = assess(start(), safe);
  const records = results.map((entry, i) => {
    const decision = decisions[i];
    if (entry.stage === "matched") {
      if (decision.status === "review") summary.eligible++;
      else {
        summary[decision.status]++;
        if (!Object.hasOwn(summary.reasons, decision.reason))
          throw Error("Unregistered stop reason.");
        summary.reasons[decision.reason as keyof DiscoverySummary["reasons"]]++;
      }
    }
    return {
      ...entry,
      ...(owners.has(entry.id) ? { directory: owners.get(entry.id) } : {}),
      row: safe.rows[i],
      status: entry.stage === "matched" ? decision.status : entry.stage,
      reason: decision.reason,
      next:
        entry.stage === "unavailable"
          ? "Restore a fresh board read. The role status is unknown."
          : entry.stage === "empty"
            ? "No published openings. Watch for a new listing."
            : entry.stage === "unmatched"
              ? "No matching title. Check scope before broadening the search."
              : decision.next,
    };
  });
  return {
    cohort,
    records,
    requests,
    summary: discoverySummary.parse(summary),
  };
}
export type DiscoveryResult = ReturnType<typeof discover>;

// Preserve the original evidence in each registered experiment while
// recognizing a newer read of the same listing. A content or permission
// change modifies the identity. New source times still face freshness checks.
export function rowKey(row: Row, discovery: boolean) {
  return discovery
    ? digest({
        ...row,
        evidence: Object.fromEntries(
          Object.entries(row.evidence).map(([key, { status, source }]) => [
            key,
            { status, source },
          ]),
        ),
      })
    : digest(row);
}

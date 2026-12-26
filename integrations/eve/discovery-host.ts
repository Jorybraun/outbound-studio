import { Directory } from "./people";
import { fetchBoard } from "./board";
import {
  boardKey,
  matchTitle,
  parseSnapshots,
  discoverySchema,
  discover,
} from "./discovery";
import { digest } from "./graph";
import type { Book } from "./book";
import type { Mission } from "./mission";
import { z } from "zod";

const envelope = z.strictObject({
  evidence: z.unknown(),
  boards: z.unknown(),
  directory: z.unknown().optional(),
  decisions: z.int().nonnegative().optional(),
});
export function compileSource(
  book: Book,
  config: Mission,
  source: unknown,
  now: Date,
) {
  const settings = discoverySchema.parse(config.discovery);
  const { evidence, boards, directory, decisions } = envelope.parse(source);
  if (settings.people && decisions !== book.people.revision())
    throw Error("Review records changed.");
  const mission = digest(config);
  const samples =
    settings.input.mode === "snapshots"
      ? parseSnapshots(settings, boards)
      : book.boards.samples(digest(config));
  return discover({
    config: settings,
    ...(settings.people
      ? {
          directory: new Directory(
            settings,
            directory,
            mission,
            book.people.decisions(mission),
            now,
            config.maxAgeHours,
          ),
        }
      : {}),
    samples,
    evidence,
    now,
    maxAgeHours: config.maxAgeHours,
    guard: (cohort) => book.guard(cohort),
  });
}

export type ReadGrant = { fingerprint: string; request?: typeof fetch };
export function registry(config: Mission) {
  const settings = discoverySchema.parse(config.discovery);
  return {
    fingerprint: digest(config),
    accounts: settings.targets.length,
    boards: settings.targets.reduce((n, t) => n + t.boards.length, 0),
    titles: settings.titles,
    input: settings.input,
    next:
      settings.input.mode === "public"
        ? "Review every board in the mission. Only the operator may enable external reads with this fingerprint."
        : "Local snapshots only. No requests can be enabled for this mission.",
  };
}

// Source reads have a different budget and grant from all model calls.
// An interrupted reservation counts against the limit even after restart.
export async function collect(
  book: Book,
  config: Mission,
  grant: ReadGrant,
  host: { signal?: AbortSignal; now?: Date; current: () => boolean },
) {
  const settings = discoverySchema.parse(config.discovery);
  const key = digest(config);
  const policy = settings.input;
  const pinned = book.standing() as { config: string; paused: boolean } | null;
  if (
    config.workspace !== book.workspace ||
    grant.fingerprint !== key ||
    policy.mode !== "public" ||
    (pinned && pinned.config !== key)
  )
    throw Error(
      "Board reads require a matching workspace and registry approval.",
    );
  if (pinned?.paused)
    return { state: "paused", more: false, attempted: 0, failed: 0 };
  const now = () => host.now ?? new Date();
  const times = book.boards.times();
  const last = (board: string) =>
    Date.parse(times.get(board) ?? "1970-01-01T00:00:00Z");
  const candidates = settings.targets
    .flatMap((t) => t.boards)
    .filter(
      (b) =>
        now().getTime() - last(boardKey(b)) >= policy.refreshHours * 3600000,
    )
    .sort((a, b) => last(boardKey(a)) - last(boardKey(b)));
  let attempted = 0,
    failed = 0,
    more = false;
  for (const board of candidates) {
    if (host.signal?.aborted || !host.current()) break;
    const at = now().toISOString();
    const budget = book.boards.usage(at);
    if (budget.used >= policy.total || budget.today >= policy.daily) break;
    if (attempted >= 3) {
      more = true;
      break;
    }
    const name = boardKey(board);
    const token = book.boards.reserve(key, name, at, policy);
    if (!token) continue;
    attempted++;
    try {
      const all = await fetchBoard(board, host.signal, grant.request);
      if (host.signal?.aborted || !host.current())
        throw Error("Source changed.");
      const read = {
        ...all,
        jobs: all.jobs.filter((j) => {
          const match = matchTitle(settings.titles, j.title);
          return match.index >= 0 || match.conflict;
        }),
      };
      book.boards.settle(name, token, { read, postings: all.jobs.length });
    } catch {
      failed++;
      book.boards.settle(name, token, null);
    }
  }
  const usage = book.boards.usage(now().toISOString());
  const state =
    usage.used >= policy.total
      ? "mission limit"
      : usage.today >= policy.daily
        ? "daily limit"
        : more
          ? "reading"
          : failed
            ? "check failures"
            : "checked";
  const result = { state, attempted, failed, ...usage, more };
  if (attempted)
    book.note("mission", "boards checked", {
      ...result,
      at: now().toISOString(),
    });
  return result;
}

// The operator may read these documents privately. Neither discovery records
// nor posting bodies enter planning or aggregate activity reports. People
// displays only a separately exported local review sheet.
export function leads(
  book: Book,
  config: Mission,
  raw: unknown,
  company?: string,
  now = new Date(),
) {
  const state = book.standing() as { config: string } | null;
  if (
    book.workspace !== config.workspace ||
    (state && state.config !== digest(config))
  )
    throw Error("The workspace does not match this registry.");
  const result = compileSource(book, config, raw, now);
  if (company) {
    const row = result.records.find((r) => r.id === company);
    if (!row) throw Error("Unregistered account.");
    return { ...row, history: book.boards.history(company) };
  }
  return {
    summary: result.summary,
    companies: result.records.map(
      ({
        id,
        company,
        stage,
        status,
        reason,
        next,
        selected,
        row,
        directory,
      }) => ({
        ...(directory ? { directory } : {}),
        id,
        company,
        stage,
        status,
        reason,
        next,
        selected,
        opening: row.opening,
      }),
    ),
  };
}

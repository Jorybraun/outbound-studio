import { readFileSync, lstatSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Book } from "./book";
import { maintain, type Maintenance } from "./factory-agent";
import { reviewAdapter } from "./factory";
import { digest } from "./graph";
import { collect, leads, type ReadGrant } from "./discovery-host";
import { dispatchOne, packets, type Permission } from "./queue";
import {
  suspendOnFault,
  missionSchema,
  cycleMission,
  type CycleInput,
} from "./mission";

// Paths come from the operator. No prompt, graph or signal can name a file.
function json(path: string) {
  try {
    const file = lstatSync(path);
    if (!file.isFile() || file.size > 64 * 1024 * 1024) return null;
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}
export function configuration(file: string) {
  const config = missionSchema.parse(json(resolve(file)));
  if (config.workspace === "fixtures")
    throw Error("Use a separate mission workspace.");
  return config;
}
function inputs(book: Book, file: string) {
  const folder = dirname(resolve(file));
  const config = json(resolve(file));
  const discover = missionSchema.safeParse(config).data?.discovery;
  return {
    config,
    feed: discover
      ? {
          evidence: json(join(folder, "hiring-evidence.json")),
          boards:
            discover.input.mode === "snapshots"
              ? json(join(folder, "board-snapshots.json"))
              : book.boards.revision(),
        }
      : json(join(folder, "signals.json")),
    observations: json(join(folder, "observations.json")),
  };
}
type Host = {
  model?: CycleInput["model"];
  reviewCode?: boolean;
  factory?: Maintenance;
  boards?: ReadGrant;
  specialists?: Permission;
  now?: Date;
  signal?: AbortSignal;
};

function checkpoint(book: Book, file: string, options: Host) {
  const source = inputs(book, file);
  const config = missionSchema.parse(source.config);
  const original = digest(source);
  return {
    source,
    context: {
      config,
      signal: options.signal,
      inputs: digest([source.feed, source.observations]),
      clock: () => options.now ?? new Date(),
      current: () =>
        !options.signal?.aborted && digest(inputs(book, file)) === original,
    },
  };
}

export function readPackets(
  book: Book,
  file: string,
  company?: string,
  now?: Date,
) {
  return packets(book, checkpoint(book, file, { now }).context, company);
}
export function readLeads(
  book: Book,
  file: string,
  company?: string,
  now = new Date(),
) {
  const { source, context } = checkpoint(book, file, { now });
  return book.readSnapshot(() =>
    leads(book, context.config, source.feed, company, now),
  );
}
export async function runFiles(book: Book, file: string, options: Host = {}) {
  const pinned = configuration(file);
  const acquisition = options.boards
    ? await collect(book, pinned, options.boards, {
        signal: options.signal,
        now: options.now,
        current: () =>
          digest(missionSchema.safeParse(json(resolve(file))).data ?? null) ===
          digest(pinned),
      })
    : undefined;
  const { source, context } = checkpoint(book, file, options);
  if (digest(context.config) !== digest(pinned))
    throw Error("Mission changed during source collection.");
  const pending =
    pinned.discovery?.input.mode === "public" &&
    book.boards.pending(context.clock().toISOString());
  const refreshing = pending || !!acquisition?.more;
  const result = await cycleMission(book, context.config, {
    feed: source.feed,
    observations: source.observations,
    model: refreshing ? undefined : options.model,
    now: options.now,
    repair: options.reviewCode
      ? async (alias) => reviewAdapter(alias)
      : undefined,
    stillCurrent: context.current,
    signal: options.signal,
  });
  // The planning lease is released before the first provider call. A second
  // controller may pause or record new holds while a specialist is working.
  const maintenance =
    !refreshing &&
    result.phase !== "busy" &&
    options.factory &&
    options.reviewCode
      ? await maintain(book, context, options.factory)
      : undefined;
  const research =
    !refreshing && options.specialists && result.phase === "observing"
      ? await dispatchOne(book, context, options.specialists)
      : undefined;
  return { ...result, research, acquisition, refreshing, maintenance };
}

// One controller per process. Data changes wake the loop and time boundaries
// still get a check. Re-read and verify inputs again at the commit boundary.
export async function supervise(
  book: Book,
  file: string,
  options: Host,
  signal: AbortSignal,
  report: (r: object) => void,
  interval = 30000,
) {
  const config = configuration(file);
  let last = "",
    lastError = "";
  while (!signal.aborted) {
    let wait = interval;
    try {
      const source = inputs(book, file);
      const key = digest([
        source,
        new Date().toISOString().slice(0, 13),
        book.history(1)[0]?.seq,
      ]);
      if (key !== last) {
        if (digest(missionSchema.parse(source.config)) !== digest(config))
          throw Error("Configuration changed.");
        const result = await runFiles(book, file, { ...options, signal });
        report(result);
        lastError = "";
        if (result.refreshing || result.research?.more) {
          last = "";
          if (result.research?.state !== "busy")
            wait = Math.min(interval, 1000);
        } else if (result.phase !== "busy")
          last = digest([
            source,
            new Date().toISOString().slice(0, 13),
            book.history(1)[0]?.seq,
          ]);
      }
    } catch {
      const slot = new Date().toISOString().slice(0, 13);
      if (lastError !== slot) {
        lastError = slot;
        const failure = {
          phase: "controller blocked",
          next: "Check the pinned configuration and storage. Inspection retries automatically.",
        };
        suspendOnFault(book);
        book.note("mission", "controller error", failure);
        report(failure);
      }
      last = "";
    }
    try {
      await delay(wait, undefined, { signal });
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }
}

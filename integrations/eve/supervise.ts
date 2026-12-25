import { readFileSync, lstatSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Book } from "./book";
import { reviewAdapter } from "./factory";
import { digest } from "./graph";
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
function inputs(file: string) {
  const folder = dirname(resolve(file));
  return {
    config: json(resolve(file)),
    feed: json(join(folder, "signals.json")),
    observations: json(join(folder, "observations.json")),
  };
}
type Host = { model?: CycleInput["model"]; reviewCode?: boolean; now?: Date };
export async function runFiles(book: Book, file: string, options: Host = {}) {
  const source = inputs(file);
  const config = missionSchema.parse(source.config);
  const original = digest(source);
  return cycleMission(book, config, {
    feed: source.feed,
    observations: source.observations,
    model: options.model,
    now: options.now,
    repair: options.reviewCode
      ? async (alias) => reviewAdapter(alias)
      : undefined,
    stillCurrent: () => digest(inputs(file)) === original,
  });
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
    try {
      const source = inputs(file);
      const key = digest([
        source,
        new Date().toISOString().slice(0, 13),
        book.history(1)[0]?.seq,
      ]);
      if (key !== last) {
        if (digest(missionSchema.parse(source.config)) !== digest(config))
          throw Error("Configuration changed.");
        const result = await runFiles(book, file, options);
        report(result);
        lastError = "";
        if (result.phase !== "busy")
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
      await delay(interval, undefined, { signal });
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }
}

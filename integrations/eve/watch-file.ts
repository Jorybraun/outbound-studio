import { randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { watchSchema, type Watch } from "../../app/agents/watch";
import type { Book } from "./book";
import { report } from "./mission-report";
import { supervise } from "./supervise";

// One private directory per invocation, never an input or caller-chosen
// destination file. Only a fully validated aggregate can replace our last file.
export class LocalLog {
  readonly path: string;
  private readonly parent: string;
  private readonly directory: string;
  private readonly session = randomUUID();
  private readonly identity: NonNullable<ReturnType<typeof lstatSync>>;
  private seq = 0;
  private last = "";
  private stopped = false;
  constructor(root = join(__dirname, "evidence")) {
    if (!lstatSync(root).isDirectory())
      throw Error("Invalid export directory.");
    this.parent = root;
    this.directory = mkdtempSync(join(root, "work-log-"));
    this.identity = lstatSync(this.directory);
    this.path = join(this.directory, "activity.json");
  }
  publish(book: Book, state: Watch["state"]) {
    if (this.stopped) throw Error("The local work log is closed.");
    const dir = lstatSync(this.directory);
    if (
      !lstatSync(this.parent).isDirectory() ||
      !dir.isDirectory() ||
      dir.dev !== this.identity.dev ||
      dir.ino !== this.identity.ino ||
      (dir.mode & 0o077) !== 0
    )
      throw Error("Private directory changed.");
    const prior = lstatSync(this.path, { throwIfNoEntry: false });
    if (
      this.last
        ? !prior?.isFile() ||
          prior.nlink !== 1 ||
          prior.size !== Buffer.byteLength(this.last) ||
          readFileSync(this.path, "utf8") !== this.last
        : !!prior
    )
      throw Error("Work log was moved or replaced.");
    const output = watchSchema.parse({
      format: "studio.watch/v1",
      session: this.session,
      seq: this.seq + 1,
      written: new Date().toISOString(),
      state,
      report: report(book),
    });
    const body = JSON.stringify(output);
    if (Buffer.byteLength(body) > 250000) throw Error("Work log is too large.");
    const next = join(this.directory, randomUUID() + ".tmp");
    writeFileSync(next, body, { flag: "wx", mode: 0o600 });
    renameSync(next, this.path);
    this.last = body;
    this.seq = output.seq;
    this.stopped = state === "stopped";
  }
}

// Reporting never grants work. The timer also captures work in progress when a
// provider is taking longer than one normal poll. Clean exit seals the file.
export async function followSupervisor(
  log: LocalLog,
  ...args: Parameters<typeof supervise>
) {
  const [book, file, options, signal, receive, interval] = args;
  let state: Watch["state"] = "running";
  let warned = false;
  function update() {
    try {
      if (!book.standing()) return;
      log.publish(book, state);
      warned = false;
    } catch {
      if (!warned)
        console.error(
          "Local work log unavailable. Check the private export directory. Research permissions are unchanged.",
        );
      warned = true;
    }
  }
  const timer = setInterval(update, 30000);
  try {
    await supervise(
      book,
      file,
      options,
      signal,
      (result) => {
        state =
          "phase" in result && result.phase === "controller blocked"
            ? "blocked"
            : "running";
        update();
        receive(result);
      },
      interval,
    );
  } finally {
    clearInterval(timer);
    state = "stopped";
    update();
  }
}

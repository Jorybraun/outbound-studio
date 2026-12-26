import { readFileSync } from "node:fs";
import { watchSchema, type Watch } from "../../app/agents/watch";
import { dailyFixture, dailyGrant, atHour } from "./daily-drill";
import { LocalLog, followSupervisor } from "./watch-file";

export function readWatch(log: LocalLog): Watch {
  return watchSchema.parse(JSON.parse(readFileSync(log.path, "utf8")));
}

// The production supervisor owns the dispatches. Only the wall clock and
// the model replies are simulated. Consume an actual file after every update.
export async function watchDrill() {
  const f = dailyFixture(),
    book = f.open(),
    log = new LocalLog(f.dir);
  const stop = new AbortController();
  const timeout = setTimeout(() => stop.abort(), 20000);
  const now = atHour(22.25);
  const receipts: Watch[] = [];
  try {
    await followSupervisor(
      log,
      book,
      f.file,
      { ...dailyGrant(), now },
      stop.signal,
      () => {
        const read = readWatch(log);
        receipts.push(read);
        switch (receipts.length) {
          case 1:
            now.setTime(+atHour(23));
            break;
          case 2:
            now.setTime(+atHour(24.25));
            break;
          case 3:
            now.setTime(+atHour(24.5));
            break;
          case 4:
            now.setTime(+atHour(25));
            break;
          default:
            stop.abort();
        }
      },
      10,
    );
    if (receipts.length !== 5) throw Error("Incomplete supervisor rehearsal.");
    return { receipts, running: receipts[4], stopped: readWatch(log) };
  } finally {
    stop.abort();
    clearTimeout(timeout);
    book.close();
  }
}

import { useEffect, useRef, useState } from "react";
import { FileClock, Square } from "lucide-react";
import { activitySchema, type Activity } from "./activity";
import { watchSchema, type Watch } from "./watch";

type LocalPicker = Window & {
  showOpenFilePicker?: (options: {
    multiple: false;
    excludeAcceptAllOption: true;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle[]>;
};

function canFollow() {
  return (
    window === window.top &&
    window.isSecureContext &&
    ["http:", "https:"].includes(location.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
    typeof (window as LocalPicker).showOpenFilePicker === "function"
  );
}

async function contents(file: File) {
  if (file.size > 250000) throw Error();
  return file.text();
}

function status(update: Watch) {
  const age = Date.now() - Date.parse(update.written);
  const stale = age > 100000 || age < -30000;
  const state =
    update.state === "stopped"
      ? "Operator stopped"
      : update.state === "blocked"
        ? "Operator blocked · Checking for updates"
        : "Checking for updates";
  return (
    (stale ? "Stale file · " : "") +
    state +
    " · Update " +
    update.seq +
    " at " +
    update.written.slice(11, 19) +
    " UTC"
  );
}

// Each new source invalidates outstanding pickers and reads. Keep the handle
// only in this poll's closure, and never request write access or upload a file.
export function useReportFile(
  replace: (report: Activity, update?: boolean) => void,
  warn: (message: string) => void,
) {
  const [supported, enable] = useState(false);
  const [following, follow] = useState(false);
  const [notice, tell] = useState("");
  const epoch = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  function invalidate() {
    ++epoch.current;
    window.clearTimeout(timer.current);
  }
  useEffect(() => {
    enable(canFollow());
    return invalidate;
  }, []);
  function cancel() {
    invalidate();
    follow(false);
    tell("");
  }

  async function read(file?: File) {
    if (!file) return;
    cancel();
    const id = epoch.current;
    try {
      const data = JSON.parse(await contents(file));
      const next =
        data?.format === "studio.watch/v1"
          ? watchSchema.parse(data).report
          : activitySchema.parse(data);
      if (epoch.current === id) replace(next);
    } catch {
      if (epoch.current === id)
        warn("Choose a Studio activity report. The current view is unchanged.");
    }
  }

  async function choose() {
    if (!canFollow()) return;
    cancel();
    warn("");
    const id = epoch.current;
    let handle: FileSystemFileHandle;
    try {
      [handle] = await (window as LocalPicker).showOpenFilePicker!({
        multiple: false,
        excludeAcceptAllOption: true,
        types: [
          {
            description: "Studio watch file",
            accept: { "application/json": [".json"] },
          },
        ],
      });
    } catch (error) {
      if (
        epoch.current === id &&
        !(error instanceof DOMException && error.name === "AbortError")
      )
        warn(
          "Could not open the local file. Choose it again or use Open report.",
        );
      return;
    }
    if (epoch.current !== id) return;
    follow(true);
    tell("Reading local file…");
    let previous: Watch | undefined;
    let lastText: string;
    async function poll() {
      if (epoch.current !== id) return;
      let problem = "The watch file is unreadable or invalid.";
      try {
        const text = await contents(await handle.getFile());
        if (epoch.current !== id) return;
        const next = watchSchema.parse(JSON.parse(text));
        if (
          previous &&
          (next.session !== previous.session ||
            next.seq < previous.seq ||
            (next.seq === previous.seq && lastText !== text))
        ) {
          problem = "The operator session or update sequence changed.";
          throw Error();
        }
        if (
          !previous ||
          JSON.stringify(previous.report) !== JSON.stringify(next.report)
        )
          replace(next.report, !!previous);
        tell(status(next));
        previous = next;
        lastText = text;
        if (next.state === "stopped") follow(false);
        else timer.current = window.setTimeout(poll, 2000);
      } catch {
        if (epoch.current !== id) return;
        cancel();
        warn(problem + " Following stopped. The current view is unchanged.");
      }
    }
    await poll();
  }

  const label = following ? "Stop following" : "Follow local file";
  const control = supported && (
    <button
      type="button"
      className="quiet wa-follow"
      aria-label={label}
      title={
        following
          ? "Stop reading the file. The operator keeps running."
          : "Choose the operator’s local watch JSON. Read only."
      }
      onClick={following ? cancel : choose}
    >
      {following ? <Square /> : <FileClock />}
      <span>{label}</span>
    </button>
  );
  return { control, notice, cancel, read };
}

import { useEffect, useRef, useState } from "react";
import { Braces, Download, Upload, X, RotateCcw } from "lucide-react";
import { fileSchema, parseFile, type Plan, type Step } from "./contract";

function download(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Files({
  value,
  close,
  apply,
}: {
  value: Plan | Step;
  close: () => void;
  apply: (v: Plan | Step) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const step = "operation" in value ? value : null;
  const name = step ? step.operation + ".step.json" : "outbound.loops.json";
  const [body, write] = useState(() => JSON.stringify(value, null, 2));
  const [error, warn] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function checked(action: (v: Plan | Step) => void) {
    try {
      action(parseFile(body, step?.operation));
      warn("");
    } catch (e) {
      warn(e instanceof Error ? e.message : "File could not be read.");
    }
  }
  return (
    <dialog
      ref={ref}
      className="lp-files"
      aria-label={step ? "Step file" : "Loop files"}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <article>
        <div className="line">
          <Braces size={18} />
          <strong>{name}</strong>
          <button
            className="push quiet"
            aria-label="Close file"
            onClick={close}
          >
            <X />
          </button>
        </div>
        <p>
          {step
            ? "Edit this action or import a compatible step. Inputs and outputs are checked before any changes are saved."
            : "Both loop definitions travel together. This file excludes people, drafts and run history. Applying it replaces the preview definitions."}
        </p>
        <textarea
          spellCheck={false}
          aria-label="Definition JSON"
          value={body}
          onChange={(e) => {
            write(e.target.value);
            warn("");
          }}
        />
        <p role="alert">{error}</p>
        <div className="line lp-file-tools">
          <label className="button">
            <Upload />
            Import
            <input
              type="file"
              accept=".json"
              aria-label="Import JSON"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                e.target.value = "";
                if (file.size > 32000) {
                  warn("Choose a file smaller than 32 KB.");
                  return;
                }
                try {
                  write(await file.text());
                  warn("");
                } catch {
                  warn("Could not read the selected file.");
                }
              }}
            />
          </label>
          <button onClick={() => checked((v) => download(v, name))}>
            <Download />
            Download
          </button>
          {step && (
            <button
              onClick={() => download(fileSchema(), "studio.step.schema.json")}
            >
              Get schema
            </button>
          )}
          <button className="primary push" onClick={() => checked(apply)}>
            Apply changes
          </button>
        </div>
      </article>
    </dialog>
  );
}
export function Reset({
  close,
  reset,
}: {
  close: () => void;
  reset: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="lp-files"
      aria-label="Reset preview"
      ref={ref}
      onCancel={close}
    >
      <article>
        <strong>Start over with the examples?</strong>
        <p>
          This will clear the preview’s saved people and drafts, and restore
          both example loops in this browser. Your main Studio is separate.
        </p>
        <div className="line">
          <button className="push" onClick={close}>
            Cancel
          </button>
          <button className="primary" onClick={reset}>
            <RotateCcw />
            Reset examples
          </button>
        </div>
      </article>
    </dialog>
  );
}

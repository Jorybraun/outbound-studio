import { AsyncLocalStorage } from "node:async_hooks";
import type { Program } from "../../app/agents/factory";
import { titleKey as installed } from "./title-key";

// After the repair is accepted, the tutorial can still reproduce the previous
// behavior in its own async task. No mission file, tool or environment setting
// can switch policies. All production work uses the installed title function.
const historical = new AsyncLocalStorage<true>();
export function replayOriginal<T>(run: () => T) {
  return historical.run(true, run);
}
export function replayProgram(): Program | undefined {
  if (historical.getStore())
    return [
      { op: "unicode", form: "NFKC" },
      { op: "lowercase" },
      { op: "words", keep: "" },
      { op: "trim" },
    ];
}
function original(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function titleKey(value: string) {
  return historical.getStore() ? original(value) : installed(value);
}

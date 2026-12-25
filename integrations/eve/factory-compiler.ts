import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expression, program, type Program } from "../../app/agents/factory";
import { digest } from "./graph";
import { titleKey, replayProgram } from "./factory-policy";

export const policyPath = "integrations/eve/title-key.ts";
export const requirements = {
  version: "studio.title-policy/v1",
  goal: "Separate programming language suffixes while matching complete title words. Preserve letters and numbers across scripts, + and # including repeated suffixes. Use Unicode compatibility normalization, lower case, single spaces for other punctuation and no outer spaces.",
  scope:
    "One pure TypeScript titleKey function only. Keep registration, evidence, guards, consent, budgets, delivery and the test oracle unchanged.",
  acceptance:
    "An unchanged base must fail. The emitted change must pass every independent case in a detached review worktree. A human must review before merge.",
} as const;

const header = "// studio.title/v1 ";
export function emit(input: Program) {
  const steps = program.parse(input);
  return (
    header +
    JSON.stringify(steps) +
    "\nexport function titleKey(value: string) {\n  return " +
    expression(steps) +
    ";\n}\n"
  );
}

// Keep the interpreter independent of the emitted TypeScript. No eval, shell,
// free-form pattern, replacement, path or import can be supplied by a model.
function compileSteps(input: Program) {
  const ops = program.parse(input).map((step) => {
    switch (step.op) {
      case "lowercase":
        return (v: string) => v.toLowerCase();
      case "trim":
        return (v: string) => v.trim();
      case "unicode":
        return (v: string) => v.normalize(step.form);
      case "spaces":
        return (v: string) => v.replace(/\s+/gu, " ");
      case "words":
        return (v: string) =>
          Array.from(v, (c) =>
            /[\p{L}\p{N}]/u.test(c) || step.keep.includes(c) ? c : " ",
          )
            .join("")
            .replace(/ +/g, " ");
    }
  });
  return (value: string) => ops.reduce((v, op) => op(v), value);
}

export const examples: [string, string][] = [
  ["C++ Engineer", "c++ engineer"],
  ["C# Engineer", "c# engineer"],
  ["C Engineer", "c engineer"],
  ["  Senior Staff: Data & AI ", "senior staff data ai"],
  ["ＵＫ (Ｆ＃)", "uk f#"],
  ["Tech—Lead / Déploiement", "tech lead déploiement"],
];
// Cross-product checks are withheld from the author. Include different scripts,
// word boundaries, full-width forms and combining marks, plus negative controls.
const stress = [
  " F# ",
  "𝐀𝐁𝐂＋＋",
  "C++",
  "c#",
  "C",
  "c+",
  "C##",
  "SRE",
  "R&D",
  "ÉQUIPE",
  "Te\u0301ch",
  "東京",
  "دعم",
  "Dev.Ops",
  "A/B",
  "  ",
];
const suffix = ["", "-Engineer", " / Platform", "\u00a0 –\tStraße  ", "…팀"];
export const checks: [string, string][] = [
  ...examples,
  ...stress.flatMap((a) =>
    suffix.map((b) => {
      const text = a + b;
      return [
        text,
        (
          text
            .normalize("NFKC")
            .toLowerCase()
            .match(/[\p{L}\p{N}+#]+/gu) ?? []
        ).join(" "),
      ] as [string, string];
    }),
  ),
];

export function evaluate(input: Program) {
  const fn = compileSteps(input);
  const failed = checks.filter(([s, want]) => fn(s) !== want).length;
  return {
    revision: digest(emit(input)).slice(0, 10),
    program: program.parse(input),
    failed,
  };
}
export function baseline() {
  const history = replayProgram();
  const source = history
    ? emit(history)
    : readFileSync(join(__dirname, "title-key.ts"), "utf8");
  const before = program.parse(
    JSON.parse(source.split("\n", 1)[0].slice(header.length)),
  );
  if (emit(before) !== source)
    throw Error("The title policy is outside the editable grammar.");
  const fn = compileSteps(before);
  if (checks.some(([s]) => fn(s) !== titleKey(s)))
    throw Error("Restart the operator with the current title policy.");
  return { source, before, ...evaluate(before) };
}

export function regression() {
  return [
    'import { titleKey } from "../title-key.ts";',
    "const cases=" + JSON.stringify(checks) + ";",
    "const failed=cases.filter(([value,expected])=>titleKey(value)!==expected).length;",
    "console.log(JSON.stringify({checks:cases.length,failed}));",
    "if(failed)process.exitCode=1;",
    "",
  ].join("\n");
}

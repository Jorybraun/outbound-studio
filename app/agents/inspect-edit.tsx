import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { z } from "zod";
import type { Activity } from "./activity";
import { checkGraph, graphSchema, toolLabels } from "./contract";
import {
  amend,
  editContract,
  editSchema,
  rewrite,
  type Rewrite,
} from "./rewrite";
import sample from "./example-edit.json";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const inspection = z.strictObject({
  case: rewrite,
  program: z.literal(editContract.version),
  campaign: hash,
  scope: hash,
  step: z.string().max(70),
  originalWorkflow: graphSchema,
  original: hash,
  workflow: graphSchema,
  revision: hash,
  version: hash,
  edit: editSchema,
});
async function revision(input: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(input));
  const sha = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(sha), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
type Round = Activity["rounds"][number];

// Consistency with an imported report does not authenticate its publisher.
// Never run the imported instruction or replace the user's canvas.
async function compare(input: unknown, edit: Rewrite, round: Round) {
  const entry = inspection.parse(input);
  const before = checkGraph(entry.originalWorkflow);
  const step = before.nodes.get(entry.step);
  if (
    step?.kind !== "agent" ||
    entry.edit.tool !== edit.tool ||
    JSON.stringify(entry.case) !== JSON.stringify(edit) ||
    ![round.a, round.b].includes(entry.original.slice(0, 10)) ||
    entry.version.slice(0, 10) !== edit.revision ||
    (await revision([entry.campaign, entry.scope])).slice(0, 10) !== edit.id ||
    (await revision([entry.scope, editContract, entry.edit])) !==
      entry.version ||
    (await revision(before.graph)) !== entry.original ||
    (await revision(checkGraph(entry.workflow).graph)) !== entry.revision
  )
    throw Error("Unmatched revision.");
  const changed = amend(step, entry.edit);
  const expected = {
    ...before.graph,
    nodes: before.graph.nodes.map((n) => (n.id === step.id ? changed : n)),
  };
  if ((await revision(expected)) !== entry.revision)
    throw Error("Unexpected workflow changes.");
  return {
    name: step.name,
    output: step.output,
    tools: step.tools.map((t) => toolLabels[t]).join(" · "),
    purpose: step.purpose,
    instruction: entry.edit.instruction,
    format: changed.purpose.slice(
      step.purpose.length + entry.edit.instruction.length + 2,
    ),
  };
}

type Comparison = Awaited<ReturnType<typeof compare>>;
export function InspectEdit({
  edit,
  round,
  example,
}: {
  edit: Rewrite;
  round: Round;
  example: boolean;
}) {
  const [data, show] = useState<Comparison>();
  const [error, warn] = useState(false);
  const readID = useRef(0);
  useEffect(() => {
    if (!example) return;
    let current = true;
    compare(sample, edit, round)
      .then((value) => {
        if (current) show(value);
      })
      .catch(() => {
        if (current) warn(true);
      });
    return () => {
      current = false;
    };
  }, [edit, round, example]);
  async function load(file?: File) {
    if (!file) return;
    const id = ++readID.current;
    show(undefined);
    warn(false);
    try {
      if (file.size > 400000) throw Error("File size.");
      const value = await compare(JSON.parse(await file.text()), edit, round);
      if (id === readID.current) show(value);
    } catch {
      if (id === readID.current) warn(true);
    }
  }
  return (
    <details className="wa-earlier wa-compare">
      <summary>
        Inspect instruction change <ChevronDown />
      </summary>
      {!example && (
        <div>
          <p>
            Open the private JSON from <code>inspect-edit {edit.id}</code>.
            Switching reports clears these details.
          </p>
          <label className="button">
            Open private edit
            <input
              type="file"
              accept=".json"
              aria-label="Open private edit"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void load(f);
              }}
            />
          </label>
        </div>
      )}
      {error && (
        <p role="alert">
          This file does not match the case and workflow. Check the revision and
          export time.
        </p>
      )}
      {data && (
        <section aria-label="Instruction comparison" className="wa-inspection">
          <h4>{data.name}</h4>
          <p>Output · {data.output}</p>
          <p>Same tools · {data.tools}</p>
          <h5>Original purpose</h5>
          <p>{data.purpose}</p>
          <h5>Added by Eve</h5>
          <p>{data.instruction}</p>
          <h5>Required evidence format</h5>
          <p>{data.format}</p>
        </section>
      )}
    </details>
  );
}

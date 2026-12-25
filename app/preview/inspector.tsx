import { useState } from "react";
import {
  ArrowRight,
  Braces,
  CircleHelp,
  CopyCheck,
  FolderInput,
  ListFilter,
  Radar,
  ScanSearch,
  ShieldCheck,
  TextQuote,
  Trash2,
} from "lucide-react";
import {
  portLabels,
  stepSchema,
  type Op,
  type Step,
  type Payload,
} from "./contract";
import { type Outcome } from "./simulate";

export const actions = {
  watch: {
    icon: Radar,
    label: "Trigger",
    explain:
      "Read each new opening from the sample job board. Check account holds first, then keep roles in your chosen location.",
    saves: "Passes matching openings to the next step.",
  },
  verify: {
    icon: ShieldCheck,
    label: "Rule",
    explain:
      "Count the sources that identify the hiring team. Put openings with too little evidence aside for review.",
    saves: "Adds the evidence and reason to this result.",
  },
  find: {
    icon: ScanSearch,
    label: "Lookup",
    explain:
      "Look up a likely hiring contact in the sample team directory. This is a fictional match. No AI model or live search is used.",
    saves:
      "Returns a name and job title. Add Save to People to keep them between visits.",
  },
  filter: {
    icon: ListFilter,
    label: "Filter",
    explain:
      "Keep only people whose job title includes this phrase. Uppercase and lowercase match.",
    saves: "Passes through matching contacts without changing them.",
  },
  save: {
    icon: FolderInput,
    label: "Save record",
    explain:
      "Save the matched contact with their company and evidence. Each person has a stable key, so repeat visits create no duplicates.",
    saves:
      "People in this browser. Each new person can trigger the draft loop.",
  },
  draft: {
    icon: TextQuote,
    label: "Draft only",
    explain:
      "Use a saved person and their verified role to prepare a local sample draft. Existing drafts remain unchanged.",
    saves:
      "Drafts in this browser. No email account or sending action exists here.",
  },
};
export function actionLine(step: Step) {
  switch (step.operation) {
    case "watch":
      return "Sample job board · " + step.settings.location;
    case "verify":
      return step.settings.minSources === 2
        ? "Require two sources"
        : "Accept one source";
    case "find":
      return "Look up the team’s contact";
    case "filter":
      return "Title includes “" + step.settings.contains + "”";
    case "save":
      return "Keep one record per person";
    case "draft":
      return "Write a draft for human review";
  }
}
const names: Record<string, string> = {
  recordId: "Saved as",
  company: "Company",
  team: "Hiring team",
  role: "Opening",
  location: "Location",
  held: "Active hold",
  person: "Contact",
  sources: "Sources",
  title: "Job title",
  reason: "Evidence check",
  status: "Status",
  body: "Draft",
};
function Fields({ data, other }: { data: Payload; other?: Payload }) {
  const rows = Object.entries(data).filter(
    ([key]) => key in names && (!other || !(key in other)),
  );
  return rows.length ? (
    <dl className="lp-fields">
      {rows.map(([key, v]) => (
        <div key={key}>
          <dt>{names[key]}</dt>
          <dd>
            {Array.isArray(v)
              ? v.join(" · ")
              : typeof v === "boolean"
                ? v
                  ? "Yes"
                  : "No"
                : v}
          </dd>
        </div>
      ))}
    </dl>
  ) : (
    <p>Passes the same fields to the next step.</p>
  );
}
export function Inspector({
  step,
  example,
  update,
  remove,
  file,
  company,
  hasSave,
}: {
  hasSave: boolean;
  step: Step;
  example?: Outcome;
  update: (s: Step) => void;
  remove: () => void;
  file: () => void;
  company: string;
}) {
  const [editing, setEdit] = useState(false);
  const meta = actions[step.operation];
  const [name, rename] = useState(step.name);
  const [settings, edit] = useState(step.settings);
  const valid = stepSchema.safeParse({ ...step, name: name.trim(), settings });
  const [tab, choose] = useState("Result");
  return (
    <section className="lp-inspect" aria-label="Step details">
      <div className="line">
        <i className="lp-glyph">
          <meta.icon />
        </i>
        <div>
          <small>{meta.label}</small>
          <h2>{step.name}</h2>
        </div>
        <button
          className="push"
          disabled={editing}
          onClick={file}
          aria-label="Open step file"
          title="Open step file"
        >
          <Braces />
          File
        </button>
      </div>
      <p>{meta.explain}</p>
      <div className="lp-ports">
        <span>{portLabels[step.input]}</span>
        <ArrowRight size={14} />
        <span>{portLabels[step.output]}</span>
      </div>
      <div className="line lp-toggle">
        {["Result", "Configure"].map((which) => (
          <button
            key={which}
            className="quiet"
            aria-pressed={which === tab}
            onClick={() => choose(which)}
          >
            {which}
          </button>
        ))}
      </div>
      {tab === "Configure" ? (
        <>
          <label>
            Step name
            <input
              value={name}
              maxLength={52}
              onChange={(e) => {
                setEdit(true);
                rename(e.target.value);
              }}
            />
          </label>
          {"location" in settings && (
            <label>
              Location
              <select
                value={settings.location}
                onChange={(e) => {
                  edit({
                    location: e.target.value as "London" | "Any location",
                  });
                  setEdit(true);
                }}
              >
                <option>London</option>
                <option>Any location</option>
              </select>
            </label>
          )}
          {"minSources" in settings && (
            <label>
              Independent sources required
              <select
                value={settings.minSources}
                onChange={(e) => {
                  edit({ minSources: Number(e.target.value) as 1 | 2 });
                  setEdit(true);
                }}
              >
                <option value={2}>Two sources</option>
                <option value={1}>One source</option>
              </select>
            </label>
          )}
          {"contains" in settings && (
            <label>
              Job title includes
              <input
                value={settings.contains}
                maxLength={60}
                onChange={(e) => {
                  edit({ contains: e.target.value });
                  setEdit(true);
                }}
              />
            </label>
          )}
          {"question" in settings && (
            <label>
              Closing question
              <textarea
                value={settings.question}
                maxLength={160}
                onChange={(e) => {
                  edit({ question: e.target.value });
                  setEdit(true);
                }}
              />
            </label>
          )}
          <div className="line">
            <button
              className="primary"
              disabled={!editing || !valid.success}
              onClick={() => {
                if (valid.success) {
                  update(valid.data);
                  setEdit(false);
                  choose("Result");
                }
              }}
            >
              Save step
            </button>
            {editing ? (
              <button
                onClick={() => {
                  rename(step.name);
                  edit(step.settings);
                  setEdit(false);
                }}
              >
                Discard
              </button>
            ) : (
              ["filter", "save"].includes(step.operation) && (
                <button onClick={remove}>
                  <Trash2 />
                  Remove step
                </button>
              )
            )}
          </div>
          <p>
            {!valid.success
              ? "Fill in each field."
              : editing
                ? "Save before opening the file or switching steps."
                : "Changes affect new simulations. Saved records stay as they were."}
          </p>
        </>
      ) : (
        <>
          <div className="line lp-cap">
            <b>{company}</b>
            <small className="push">Example</small>
          </div>
          {example ? (
            <>
              <h4>Receives · {portLabels[step.input]}</h4>
              <Fields data={example.input} />
              {example.output ? (
                <>
                  <h4>Returns · {portLabels[step.output]}</h4>
                  <Fields data={example.output} other={example.input} />
                </>
              ) : (
                <div className="lp-hint">
                  <CircleHelp />
                  {example.note}
                </div>
              )}
            </>
          ) : (
            <div className="lp-hint">
              <CircleHelp />
              {step.operation === "draft"
                ? "Save a person in the first loop to preview their draft."
                : "This opening stopped earlier. Select the last checked step to see why."}
            </div>
          )}
          <h4 className="line">
            <CopyCheck size={15} />
            What gets saved?
          </h4>
          <p>
            {step.operation === "find" && hasSave
              ? "The next save step keeps this contact in People if the remaining checks pass."
              : step.operation === "save" && example?.output
                ? "The full person record, including the role and sources, goes into People."
                : meta.saves}
          </p>
        </>
      )}
    </section>
  );
}

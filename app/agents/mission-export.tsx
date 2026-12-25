import { useState } from "react";
import { Download } from "lucide-react";
import type { Graph } from "./contract";

export function downloadJSON(name: string, value: unknown) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mission(workflow: Graph, objective: string) {
  const agents = workflow.nodes.filter((n) => n.kind === "agent");
  if (!agents.length) throw Error("Add an agent before exporting a mission.");
  const models = new Set(agents.map((a) => a.model));
  models.delete("workspace/default");
  if (models.size > 1)
    throw Error(
      "Use one named model across agents. Other agents can use workspace/default.",
    );
  if (objective.length < 5 || objective.length > 2400)
    throw Error("Enter an objective between 5 and 2,400 characters.");
  return {
    format: "studio.mission/v1",
    workspace: "preview-" + crypto.randomUUID(),
    source: { id: "hiring-board", openingAliases: [] },
    objective,
    days: 14,
    maxAgeHours: 72,
    maxPlanningSessions: 1,
    model: "fixture/offline",
    tools: [...new Set(agents.flatMap((a) => a.tools))],
    specialistSessions: { daily: agents.length, total: agents.length },
    workflow,
  };
}

export function MissionExport({
  checked,
  clearError,
}: {
  checked: (action: (graph: Graph) => void) => void;
  clearError: () => void;
}) {
  const [objective, setObjective] = useState(
    "Find a verified hiring need and prepare a short introduction for human review.",
  );
  return (
    <div className="ac-mission">
      <p>
        Save this workflow and its goal in <code>mission.json</code>. The
        offline test uses fictional companies and scripted responses.
        Downloading keeps your model choices and starts no agent.
      </p>
      <label htmlFor="mission-goal">Mission objective</label>
      <textarea
        id="mission-goal"
        maxLength={2400}
        value={objective}
        onChange={(e) => {
          setObjective(e.target.value);
          clearError();
        }}
      />
      <div className="line">
        <small>One planning session · Research for one company</small>
        <button
          className="primary push"
          onClick={() =>
            checked((graph) =>
              downloadJSON("mission.json", mission(graph, objective.trim())),
            )
          }
        >
          <Download />
          Download mission
        </button>
      </div>
      <section>
        <h4>Try it offline</h4>
        <p>
          Open <code>integrations/eve</code> in a terminal. Replace both paths
          with private locations outside the project.
        </p>
        <code className="ac-command">
          npm run --silent studio -- try-mission /path/to/mission.json &gt;
          /path/to/report.json
        </code>
        <p>
          Return to <b>Work log</b>, choose <b>Open report</b> and select{" "}
          <code>report.json</code>.
        </p>
      </section>
    </div>
  );
}

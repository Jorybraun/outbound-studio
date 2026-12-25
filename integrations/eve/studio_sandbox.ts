import { defineTool } from "eve/tools";
import { z } from "zod";
import { cycle, sandboxHistory } from "../../integrations/eve/sandbox";

export default defineTool({
  description:
    "Inspect the isolated hourly work plan and 24 recent checks, or test a source change in a fictional pipeline. Rollback suspends repairs for this revision. No Studio deployment.",
  inputSchema: z.strictObject({
    source: z.enum(["hiring", "support"]),
    scenario: z.enum(["normal", "renamed"]),
    action: z.enum(["check", "history", "rollback"]),
  }),
  execute({ source, scenario, action }) {
    return action === "history"
      ? sandboxHistory(source)
      : cycle(source, scenario, action);
  },
});

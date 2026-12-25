import { defineTool } from "eve/tools";
import { z } from "zod";
import { monitor, recent } from "../../integrations/eve/journal";

export default defineTool({
  description:
    "Read recent fixture checks or run a diagnosis and record it locally. Return a proposed repair for human review only.",
  inputSchema: z.strictObject({
    source: z.enum(["hiring", "support"]),
    action: z.enum(["normal", "renamed", "history"]),
  }),
  execute({ source, action }) {
    return action === "history"
      ? recent(source)
      : monitor(source, action, "tool");
  },
});

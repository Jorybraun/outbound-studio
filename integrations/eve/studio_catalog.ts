import { defineTool } from "eve/tools";
import { z } from "zod";
import { catalog } from "../../app/preview/pipeline/tools";

export default defineTool({
  description:
    "List Studio’s registered fixture sources, rules and starter pipelines before proposing a revision.",
  inputSchema: z.strictObject({}),
  execute() {
    return catalog();
  },
});

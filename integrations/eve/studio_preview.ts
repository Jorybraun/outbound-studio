import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  pipelineSchema,
  simulatePipeline,
} from "../../app/preview/pipeline/tools";

export default defineTool({
  description:
    "Check a proposed pipeline against fictional records. Use renamed to test a changed source field. Return simulation results and the exact proposal for operator review. Nothing is activated.",
  inputSchema: z.strictObject({
    definition: pipelineSchema,
    scenario: z.enum(["normal", "renamed"]),
  }),
  execute({ definition, scenario }) {
    const simulation = simulatePipeline(definition, scenario);
    return {
      scenario,
      simulation,
      pipelineJSON: JSON.stringify(definition, null, 2),
    };
  },
});

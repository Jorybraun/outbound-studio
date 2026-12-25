import { defineAgent } from "eve";

// The operator chooses a provider and model before enabling the optional chat host.
const model = process.env.STUDIO_EVE_MODEL?.trim();
if (!model)
  throw Error(
    "Set STUDIO_EVE_MODEL to an approved Gateway model before starting this agent.",
  );
export default defineAgent({
  model,
  defaultTools: false,
  limits: {
    sessionUsage: ({ total }) =>
      total.outputTokens >= 8000 || total.inputTokens >= 64000,
    sessionTimeoutMs: 60 * 60 * 1000,
  },
});

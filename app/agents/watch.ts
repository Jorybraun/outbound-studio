import { z } from "zod";
import { activitySchema } from "./activity";

// A heartbeat attests to a recent local export. Only "checked" on the
// underlying activity indicates when the operator last inspected inputs.
export const watchSchema = z.strictObject({
  format: z.literal("studio.watch/v1"),
  session: z.uuid(),
  seq: z.int().positive(),
  written: z.iso.datetime(),
  state: z.enum(["running", "stopped", "blocked"]),
  report: activitySchema.refine((r) => r.mode === "local"),
});
export type Watch = z.infer<typeof watchSchema>;

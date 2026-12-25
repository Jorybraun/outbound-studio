import { defineSchedule } from "eve/schedules";
import { hourlyChecks } from "../../integrations/eve/sandbox";

// Only run this optional schedule inside a dedicated, local fixture project.
export default defineSchedule({
  cron: "0 * * * *",
  timezone: "UTC",
  run() {
    hourlyChecks();
  },
});

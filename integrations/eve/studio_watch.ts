import { defineSchedule } from "eve/schedules";
import { monitor } from "../../integrations/eve/journal";

// A local rehearsal, intentionally independent of any model or channel.
export default defineSchedule({
  cron: "0 9 * * 1-5",
  timezone: "UTC",
  run() {
    monitor("hiring", "renamed", "schedule");
  },
});

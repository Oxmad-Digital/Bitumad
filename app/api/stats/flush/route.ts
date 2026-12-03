import { handleSchedule } from "@vercel/schedules";
import { flushStats } from "@/lib/stats-flush";

// Private function (schedule/v1beta trigger in vercel.json): only Vercel's scheduler can call it,
// every night at 00:05 Madagascar time.
export const POST = handleSchedule(async (metadata) => {
  const result = await flushStats();
  console.log(`${metadata.name} ${metadata.executionId}: ${result.days.join(", ") || "no day"} — ${result.views} views, ${result.vitals} vitals`);
});

import { todayInClinicTz, toDateKey } from "@/lib/week";

/** The Saturday that ends the clinic week we're in now (today, if today is a Saturday). Weeks run Sunday to Saturday, as in lib/week.ts. */
export function currentWeekEnding(today: Date = todayInClinicTz()): string {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
  return toDateKey(d);
}

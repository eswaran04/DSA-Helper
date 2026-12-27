/** India has no daylight saving, so a fixed offset is exact. */
const IST_OFFSET_MIN = 5 * 60 + 30;
/** The study day ends at 3 am, so late-night work counts for the evening before. */
const ROLLOVER_MIN = 3 * 60;
const DAY_MS = 86_400_000;

const toMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function studyDate(now: Date = new Date()): string {
  return toDate(now.getTime() + (IST_OFFSET_MIN - ROLLOVER_MIN) * 60_000);
}

export function addDays(date: string, n: number): string {
  return toDate(toMs(date) + n * DAY_MS);
}

/** Whole days from `a` to `b`. Positive when `b` is later. */
export function diffDays(a: string, b: string): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** The Monday of the week that holds `date`. */
export function isoWeekStart(date: string): string {
  const weekday = (new Date(toMs(date)).getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
}

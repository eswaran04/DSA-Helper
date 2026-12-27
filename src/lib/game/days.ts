import type { Attempt, Session } from "./types";

export const KEEP_MINUTES = 10;
export const FULL_MINUTES = 60;

export interface DaySummary {
  minutes: number;
  attempts: number;
  /** Enough was done to keep the streak. */
  kept: boolean;
  /** The full hour or a whole set was done. */
  full: boolean;
}

export type Days = Map<string, DaySummary>;

export function summarise(attempts: Attempt[], sessions: Session[]): Days {
  const days: Days = new Map();
  const get = (date: string) => {
    let d = days.get(date);
    if (!d) days.set(date, (d = { minutes: 0, attempts: 0, kept: false, full: false }));
    return d;
  };
  for (const s of sessions) get(s.studyDate).minutes += s.minutes;
  for (const a of attempts) {
    const d = get(a.studyDate);
    d.attempts += 1;
    if (a.completedSet) d.full = true;
  }
  for (const d of days.values()) {
    d.kept = d.attempts > 0 || d.minutes >= KEEP_MINUTES;
    d.full = d.full || d.minutes >= FULL_MINUTES;
  }
  return days;
}

export function keptDates(days: Days): string[] {
  return [...days].filter(([, d]) => d.kept).map(([date]) => date).sort();
}

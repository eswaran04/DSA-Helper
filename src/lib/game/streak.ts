import { addDays, diffDays } from "./studyDay";

export const START_FREEZES = 1;
export const MAX_FREEZES = 2;
export const DAYS_PER_FREEZE = 7;

export interface Streak {
  current: number;
  best: number;
  /** Every day studied, ever. Never goes down. */
  totalDays: number;
  freezes: number;
  frozenDates: string[];
  /** First day back after each broken streak. */
  returnDates: string[];
  todayKept: boolean;
  atRisk: boolean;
}

/**
 * Replays the kept days in order. Freezes cover a gap only when they cover all
 * of it; a longer gap resets the streak and leaves the freezes untouched.
 */
export function computeStreak(kept: string[], today: string): Streak {
  const dates = [...new Set(kept)].filter((d) => d <= today).sort();
  const frozenDates: string[] = [];
  const returnDates: string[] = [];
  let current = 0;
  let best = 0;
  let freezes = START_FREEZES;
  let prev: string | null = null;

  const coverGap = (after: string, before: string): boolean => {
    const missed = diffDays(after, before) - 1;
    if (missed <= 0) return true;
    if (missed > freezes) return false;
    freezes -= missed;
    for (let i = 1; i <= missed; i++) frozenDates.push(addDays(after, i));
    return true;
  };

  for (const date of dates) {
    if (prev && !coverGap(prev, date)) {
      current = 0;
      returnDates.push(date);
    }
    current += 1;
    best = Math.max(best, current);
    if (current % DAYS_PER_FREEZE === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
    prev = date;
  }

  const todayKept = prev === today;
  if (prev && !todayKept && !coverGap(prev, today)) current = 0;

  return {
    current, best, totalDays: dates.length, freezes, frozenDates, returnDates,
    todayKept, atRisk: !todayKept && current > 0,
  };
}

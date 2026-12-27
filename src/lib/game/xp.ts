import type { Days } from "./days";
import type { Attempt } from "./types";

export const XP = {
  maxMinutes: 90,
  attempt: 20,
  outcome: { alone: 15, hint: 5, stuck: 0 },
  comeback: 25,
  fullDay: 30,
  firstDayBack: 30,
} as const;

export interface Comeback {
  problemId: number;
  stuckOn: string;
  solvedOn: string;
}

export interface XpResult {
  total: number;
  byDay: Map<string, number>;
  /** Problems once stuck, later solved alone. */
  comebacks: Comeback[];
}

const byDate = (a: Attempt, b: Attempt) => a.studyDate.localeCompare(b.studyDate);

export function computeXp(attempts: Attempt[], days: Days, returnDates: string[]): XpResult {
  const byDay = new Map<string, number>();
  const add = (date: string, n: number) => byDay.set(date, (byDay.get(date) ?? 0) + n);
  const stuckOn = new Map<number, string>();
  const comebacks: Comeback[] = [];
  const cameBack = new Set<number>();

  for (const a of [...attempts].sort(byDate)) {
    add(a.studyDate, XP.attempt + XP.outcome[a.outcome]);
    if (a.outcome === "stuck") {
      stuckOn.set(a.problemId, a.studyDate);
    } else if (a.outcome === "alone" && stuckOn.has(a.problemId) && !cameBack.has(a.problemId)) {
      cameBack.add(a.problemId);
      comebacks.push({ problemId: a.problemId, stuckOn: stuckOn.get(a.problemId)!, solvedOn: a.studyDate });
      add(a.studyDate, XP.comeback);
    }
  }
  for (const [date, d] of days) {
    if (d.minutes > 0) add(date, Math.min(d.minutes, XP.maxMinutes));
    if (d.full) add(date, XP.fullDay);
  }
  for (const date of returnDates) add(date, XP.firstDayBack);

  let total = 0;
  for (const n of byDay.values()) total += n;
  return { total, byDay, comebacks };
}

export interface Level {
  level: number;
  into: number;
  need: number;
}

/** Leaving level L costs 100 x L. */
export function levelFor(total: number): Level {
  let level = 1;
  let into = total;
  while (into >= 100 * level) {
    into -= 100 * level;
    level += 1;
  }
  return { level, into, need: 100 * level };
}

import type { Days } from "./days";
import { addDays, diffDays, isoWeekStart } from "./studyDay";
import type { Attempt } from "./types";

const CHALLENGES = [
  { id: "days", name: "Show up on 5 days", target: 5 },
  { id: "minutes", name: "Study for 240 minutes", target: 240 },
  { id: "alone", name: "Solve 3 problems alone", target: 3 },
] as const;

export interface Challenge {
  id: (typeof CHALLENGES)[number]["id"];
  name: string;
  progress: number;
  target: number;
  won: boolean;
  weekStart: string;
}

const EPOCH_MONDAY = "2027-01-04";

export function weeklyChallenge(today: string, attempts: Attempt[], days: Days): Challenge {
  const weekStart = isoWeekStart(today);
  const weekEnd = addDays(weekStart, 6);
  const week = diffDays(EPOCH_MONDAY, weekStart) / 7;
  const n = CHALLENGES.length;
  const { id, name, target } = CHALLENGES[((week % n) + n) % n];

  const inWeek = (date: string) => date >= weekStart && date <= weekEnd;
  const weekDays = [...days].filter(([date]) => inWeek(date)).map(([, d]) => d);
  const progress = {
    days: weekDays.filter((d) => d.kept).length,
    minutes: weekDays.reduce((sum, d) => sum + d.minutes, 0),
    alone: attempts.filter((a) => inWeek(a.studyDate) && a.outcome === "alone").length,
  }[id];
  return { id, name, target, progress, won: progress >= target, weekStart };
}

export function challengesWon(attempts: Attempt[], days: Days): number {
  const weeks = new Set([...days.keys()].map(isoWeekStart));
  return [...weeks].filter((w) => weeklyChallenge(w, attempts, days).won).length;
}

import type { Attempt } from "./types";

export interface BadgeInput {
  bestStreak: number;
  totalDays: number;
  /** Times you came back after a broken streak. */
  returns: number;
  attempts: Attempt[];
  /** Problems once stuck, later solved alone. */
  comebacks: number;
  challenges: number;
  topicsDone: number;
}

export interface Badge {
  id: string;
  name: string;
  how: string;
  progress: number;
  target: number;
  earned: boolean;
}

export function badges(x: BadgeInput): Badge[] {
  const problems = new Set(x.attempts.map((a) => a.problemId)).size;
  const stuck = x.attempts.filter((a) => a.outcome === "stuck").length;
  const list: [id: string, name: string, how: string, value: number, target: number][] = [
    ["first", "First day", "Study on 1 day", x.totalDays, 1],
    ["honest", "Honest log", "Log something as stuck", stuck, 1],
    ["week", "Seven in a row", "Reach a 7-day streak", x.bestStreak, 7],
    ["back", "Came back", "Return after a broken streak", x.returns, 1],
    ["turn1", "Turned it around", "Beat something that once had you stuck", x.comebacks, 1],
    ["p25", "25 done", "Log 25 different items", problems, 25],
    ["topic", "Topic finished", "Finish everything in a topic", x.topicsDone, 1],
    ["month", "Thirty in a row", "Reach a 30-day streak", x.bestStreak, 30],
    ["weekly4", "Four good weeks", "Win 4 weekly challenges", x.challenges, 4],
    ["turn10", "Hard to stop", "Beat 10 that once had you stuck", x.comebacks, 10],
    ["p100", "100 done", "Log 100 different items", problems, 100],
    ["d100", "100 days", "Study on 100 days in total", x.totalDays, 100],
  ];
  return list.map(([id, name, how, value, target]) => ({
    id, name, how, target, progress: Math.min(value, target), earned: value >= target,
  }));
}

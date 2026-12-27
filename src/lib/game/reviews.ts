import { addDays } from "./studyDay";
import type { Attempt } from "./types";

const STUCK_STEPS = [3, 7, 21];
const HINT_STEPS = [7];

export interface Review {
  problemId: number;
  due: string;
}

/** Every open review, oldest due date first. */
export function reviewQueue(attempts: Attempt[]): Review[] {
  const byProblem = new Map<number, Attempt[]>();
  for (const a of [...attempts].sort((x, y) => x.studyDate.localeCompare(y.studyDate))) {
    byProblem.set(a.problemId, [...(byProblem.get(a.problemId) ?? []), a]);
  }

  const queue: Review[] = [];
  for (const [problemId, list] of byProblem) {
    let steps: number[] | null = null;
    let step = 0;
    let last = "";
    for (const a of list) {
      last = a.studyDate;
      if (a.outcome === "stuck") {
        steps = STUCK_STEPS;
        step = 0;
      } else if (a.outcome === "hint") {
        // An open review repeats its current step; otherwise one check in a week.
        if (!steps) {
          steps = HINT_STEPS;
          step = 0;
        }
      } else if (steps && ++step >= steps.length) {
        steps = null;
        step = 0;
      }
    }
    if (steps) queue.push({ problemId, due: addDays(last, steps[step]) });
  }
  return queue.sort((a, b) => a.due.localeCompare(b.due) || a.problemId - b.problemId);
}

/** At most one review a day, so reviews never eat the hour. */
export function reviewForToday(attempts: Attempt[], today: string): number | null {
  const seenBefore = new Set(attempts.filter((a) => a.studyDate < today).map((a) => a.problemId));
  if (attempts.some((a) => a.studyDate === today && seenBefore.has(a.problemId))) return null;
  const first = reviewQueue(attempts)[0];
  return first && first.due <= today ? first.problemId : null;
}

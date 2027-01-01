import type { Attempt } from "./types";

export interface PlanProblem {
  id: number;
  /** Place in the plan, not a calendar date. */
  day: number;
  sort: number;
  /** Finished before it was tracked here. */
  doneBefore?: boolean;
}

export type TodayState = "empty" | "active" | "setDone" | "allDone";

export interface TodayView<P extends PlanProblem> {
  state: TodayState;
  day: number | null;
  problems: (P & { doneToday: boolean })[];
}

export const inPlanOrder = (a: PlanProblem, b: PlanProblem) => a.day - b.day || a.sort - b.sort || a.id - b.id;

/**
 * The current plan day is the first one with an unattempted problem, so missed
 * days shift the plan instead of building a backlog.
 */
export function todayView<P extends PlanProblem>(
  problems: P[], attempts: Attempt[], today: string, keepGoing = false,
): TodayView<P> {
  if (problems.length === 0) return { state: "empty", day: null, problems: [] };

  const ordered = [...problems].sort(inPlanOrder);
  const attempted = new Set([...attempts.map((a) => a.problemId), ...problems.filter((p) => p.doneBefore).map((p) => p.id)]);
  const doneToday = new Set(attempts.filter((a) => a.studyDate === today).map((a) => a.problemId));
  const finishedToday = new Set(
    attempts.filter((a) => a.studyDate === today && a.completedSet).map((a) => a.problemId),
  );
  const show = (day: number) =>
    ordered
      .filter((p) => p.day === day && (!attempted.has(p.id) || doneToday.has(p.id)))
      .map((p) => ({ ...p, doneToday: doneToday.has(p.id) }));

  const next = ordered.find((p) => !attempted.has(p.id));
  // A later day can hold an item that was finished in another sheet today. That does not finish it here.
  const finishedDay = ordered.filter((p) => finishedToday.has(p.id) && (!next || p.day < next.day)).at(-1)?.day ?? null;

  if (!next) return { state: "allDone", day: finishedDay, problems: finishedDay === null ? [] : show(finishedDay) };

  const nextStarted = ordered.some((p) => p.day === next.day && doneToday.has(p.id));
  if (finishedDay !== null && !nextStarted && !keepGoing) {
    return { state: "setDone", day: finishedDay, problems: show(finishedDay) };
  }
  return { state: "active", day: next.day, problems: show(next.day) };
}

/** True when logging `problemId` leaves its plan day with nothing open. */
export function completesSet(problems: PlanProblem[], attemptedIds: Set<number>, problemId: number): boolean {
  if (attemptedIds.has(problemId)) return false;
  const day = problems.find((p) => p.id === problemId)?.day;
  if (day === undefined) return false;
  return problems.every((p) => p.day !== day || p.id === problemId || attemptedIds.has(p.id));
}

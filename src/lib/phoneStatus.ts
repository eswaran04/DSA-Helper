import type { Loaded } from "@/db/store";
import { addDays, studyDate } from "./game/studyDay";
import { buildOverview } from "./overview";

export type PhoneState = "notStarted" | "done" | "empty" | "allDone" | "pending";

/** What the iPhone app needs to decide whether social apps stay open. */
export function phoneStatus(data: Loaded, now: Date) {
  const today = studyDate(now);
  const o = buildOverview(data, today);
  const state = ((): PhoneState => {
    if (o.daysToStart > 0) return "notStarted";
    // Read from the log, because the plan moves on once the next set is started.
    if (data.attempts.some((a) => a.studyDate === today && a.completedSet)) return "done";
    if (o.plan.state === "empty") return "empty";
    if (o.plan.state === "allDone") return "allDone";
    return "pending";
  })();
  return {
    studyDate: today,
    startDate: data.startDate,
    /** When this answer stops being true: the next study day starts at 3 am India time. */
    resetsAt: `${addDays(today, 1)}T03:00:00+05:30`,
    state,
    blocked: state === "pending",
    streak: o.streak.current,
    problems: o.plan.problems.map((p) => ({ title: p.title, link: p.link, difficulty: p.difficulty, done: p.doneToday })),
  };
}

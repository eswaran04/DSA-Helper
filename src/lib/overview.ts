import type { Item, Loaded, Problem } from "@/db/store";
import { badges } from "./game/badges";
import { challengesWon, weeklyChallenge } from "./game/challenge";
import { keptDates, summarise } from "./game/days";
import { reviewForToday, reviewQueue } from "./game/reviews";
import { todayView } from "./game/schedule";
import { computeStreak } from "./game/streak";
import { diffDays } from "./game/studyDay";
import { computeXp, levelFor } from "./game/xp";
import { subjectOf, topicsOf, type Subject } from "./subjects";

interface Tally {
  name: string;
  done: number;
  total: number;
}

const count = <T extends Tally>(map: Map<string, T>, key: string, fresh: T, isDone: boolean) => {
  const t = map.get(key) ?? fresh;
  t.total += 1;
  if (isDone) t.done += 1;
  map.set(key, t);
};

/** How much of each subject is done, in the order the subjects appear. */
export function subjectsOf(items: Item[], done: Set<number>) {
  const subjects = new Map<string, Tally & { subject: Subject }>();
  for (const p of items) {
    const subject = subjectOf(p.subject);
    count(subjects, subject.name, { name: subject.name, subject, done: 0, total: 0 }, done.has(p.id));
  }
  return [...subjects.values()];
}

/**
 * Everything the screens show, worked out from the raw log. Today comes from the active sheet. Progress counts
 * every item once, whichever sheet holds it, so switching sheets never changes it.
 */
export function buildOverview(data: Loaded, today: string, keepGoing = false) {
  const { items, problems, attempts, sessions } = data;
  const days = summarise(attempts, sessions);
  const streak = computeStreak(keptDates(days), today);
  const xp = computeXp(attempts, days, streak.returnDates);
  /** Every item. Those in the active sheet also have their place in it. */
  const byId = new Map<number, Item & Partial<Problem>>([...items, ...problems].map((p) => [p.id, p]));
  // Everything finished, whether it was logged here or before.
  const done = new Set([...attempts.map((a) => a.problemId), ...items.filter((p) => p.doneBefore).map((p) => p.id)]);

  const topics = new Map<string, Tally>();
  for (const p of items) for (const name of topicsOf(p.topic)) count(topics, name.toLowerCase(), { name, done: 0, total: 0 }, done.has(p.id));
  const topicList = [...topics.values()];
  const sheets = data.sheets.map((s) => {
    const held = data.placements.filter((p) => p.sheetId === s.id);
    return { ...s, done: held.filter((p) => done.has(p.problemId)).length, total: held.length };
  });
  const reviewId = reviewForToday(attempts, today);

  return {
    today,
    startDate: data.startDate,
    daysToStart: Math.max(0, diffDays(today, data.startDate)),
    days, streak, xp,
    level: levelFor(xp.total),
    plan: todayView(problems, attempts, today, keepGoing),
    review: reviewId === null ? null : (byId.get(reviewId) ?? null),
    reviewsWaiting: reviewQueue(attempts).length,
    byId, done, sheets,
    topics: topicList,
    subjects: subjectsOf(items, done),
    challenge: weeklyChallenge(today, attempts, days),
    badges: badges({
      bestStreak: streak.best, totalDays: streak.totalDays, returns: streak.returnDates.length, attempts,
      comebacks: xp.comebacks.length, challenges: challengesWon(attempts, days),
      topicsDone: topicList.filter((t) => t.done === t.total).length,
    }),
  };
}

export type Overview = ReturnType<typeof buildOverview>;

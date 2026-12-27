import type { Loaded } from "@/db/store";
import { badges } from "./game/badges";
import { challengesWon, weeklyChallenge } from "./game/challenge";
import { keptDates, summarise } from "./game/days";
import { reviewForToday, reviewQueue } from "./game/reviews";
import { todayView } from "./game/schedule";
import { computeStreak } from "./game/streak";
import { diffDays } from "./game/studyDay";
import { computeXp, levelFor } from "./game/xp";

/** Everything the screens show, worked out from the raw log. */
export function buildOverview(data: Loaded, today: string, keepGoing = false) {
  const { problems, attempts, sessions } = data;
  const days = summarise(attempts, sessions);
  const streak = computeStreak(keptDates(days), today);
  const xp = computeXp(attempts, days, streak.returnDates);
  const byId = new Map(problems.map((p) => [p.id, p]));
  const attempted = new Set(attempts.map((a) => a.problemId));

  const topics = new Map<string, { name: string; done: number; total: number }>();
  for (const p of problems) {
    const name = p.topic ?? "No topic";
    const key = name.toLowerCase();
    const t = topics.get(key) ?? { name, done: 0, total: 0 };
    t.total += 1;
    if (attempted.has(p.id)) t.done += 1;
    topics.set(key, t);
  }
  const topicList = [...topics.values()];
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
    byId, attempted,
    topics: topicList,
    challenge: weeklyChallenge(today, attempts, days),
    badges: badges({
      bestStreak: streak.best, totalDays: streak.totalDays, returns: streak.returnDates.length, attempts,
      comebacks: xp.comebacks.length, challenges: challengesWon(attempts, days),
      topicsDone: topicList.filter((t) => t.name !== "No topic" && t.done === t.total).length,
    }),
  };
}

export type Overview = ReturnType<typeof buildOverview>;

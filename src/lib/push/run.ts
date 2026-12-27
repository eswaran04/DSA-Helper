import { peopleWithReminders } from "@/db/accounts";
import { claimPush, deleteSubscription, getSlot, listSubscriptions, loadAll, type Db } from "@/db/store";
import { isLong } from "../game/session";
import { studyDate } from "../game/studyDay";
import { buildOverview } from "../overview";
import { decide, type PushKind, type PushMessage } from "./decide";
import type { Send } from "./send";

export async function broadcast(db: Db, user: number, message: PushMessage, tag: string, send: Send): Promise<number> {
  const subs = await listSubscriptions(db, user);
  const results = await Promise.all(subs.map(async (s) => {
    const result = await send(s, JSON.stringify({ ...message, tag, url: "/" }));
    if (result === "gone") await deleteSubscription(db, user, s.endpoint);
    return result;
  }));
  return results.filter((r) => r === "sent").length;
}

export type RunResult = { status: "quiet" | "repeat" } | { status: "sent"; devices: number };

/** Handles one scheduled push for one person. Safe to call twice. */
export async function runPush(db: Db, user: number, kind: PushKind, send: Send, now = new Date()): Promise<RunResult> {
  const today = studyDate(now);
  const [data, slot] = await Promise.all([loadAll(db, user), getSlot(db, user, today)]);
  const o = buildOverview(data, today);
  const message = decide(kind, {
    started: o.daysToStart === 0,
    done: o.streak.todayKept,
    studying: data.active !== null && !isLong(data.active.startedAt, now),
    slot,
    streak: o.streak.current,
    totalDays: o.streak.totalDays,
    nextTitle: o.plan.problems.find((p) => !p.doneToday)?.title ?? null,
  });
  if (!message) return { status: "quiet" };
  if (!(await claimPush(db, user, today, kind, now))) return { status: "repeat" };
  return { status: "sent", devices: await broadcast(db, user, message, kind, send) };
}

/** Runs one scheduled push for everyone. One person's failure does not stop the rest. */
export async function runPushForAll(db: Db, kind: PushKind, send: Send, now = new Date()) {
  const counts = { sent: 0, quiet: 0, repeat: 0, failed: 0 };
  const waiting = await peopleWithReminders(db);
  const worker = async () => {
    for (let user = waiting.shift(); user !== undefined; user = waiting.shift()) {
      try {
        counts[(await runPush(db, user, kind, send, now)).status] += 1;
      } catch (e) {
        counts.failed += 1;
        console.error("Reminder failed for one person", (e as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return counts;
}

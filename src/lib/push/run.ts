import { claimPush, deleteSubscription, getSlot, listSubscriptions, loadAll, type Db } from "@/db/store";
import { isLong } from "../game/session";
import { studyDate } from "../game/studyDay";
import { buildOverview } from "../overview";
import { decide, type PushKind, type PushMessage } from "./decide";
import type { Send } from "./send";

export async function broadcast(db: Db, message: PushMessage, tag: string, send: Send): Promise<number> {
  const subs = await listSubscriptions(db);
  const results = await Promise.all(subs.map(async (s) => {
    const result = await send(s, JSON.stringify({ ...message, tag, url: "/" }));
    if (result === "gone") await deleteSubscription(db, s.endpoint);
    return result;
  }));
  return results.filter((r) => r === "sent").length;
}

export type RunResult = { status: "quiet" | "repeat" } | { status: "sent"; devices: number };

/** Handles one scheduled push. Safe to call twice. */
export async function runPush(db: Db, kind: PushKind, send: Send, now = new Date()): Promise<RunResult> {
  const today = studyDate(now);
  const [data, slot] = await Promise.all([loadAll(db), getSlot(db, today)]);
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
  if (!(await claimPush(db, today, kind, now))) return { status: "repeat" };
  return { status: "sent", devices: await broadcast(db, message, kind, send) };
}

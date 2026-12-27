import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { completesSet, inPlanOrder } from "@/lib/game/schedule";
import { isStale, LONG_SESSION_MIN } from "@/lib/game/session";
import { studyDate } from "@/lib/game/studyDay";
import type { Attempt, Outcome, Session } from "@/lib/game/types";
import { mergePlan } from "@/lib/import/merge";
import type { ImportRow } from "@/lib/import/parse";
import type { Slot } from "@/lib/push/decide";
import * as schema from "./schema";
import { attempts, dailyChoices, loginAttempts, problems, pushLog, pushSubscriptions, sessions, settings } from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Problem = typeof problems.$inferSelect;
export type ActiveSession = typeof sessions.$inferSelect;

export const DEFAULT_START = "2027-01-01";

export interface Loaded {
  startDate: string;
  problems: Problem[];
  attempts: (Attempt & { note: string | null })[];
  sessions: Session[];
  active: ActiveSession | null;
}

export const listProblems = (db: Db) =>
  db.select().from(problems).orderBy(asc(problems.day), asc(problems.sort), asc(problems.id));

export async function loadAll(db: Db): Promise<Loaded> {
  const [conf, probs, atts, sess] = await Promise.all([
    db.select().from(settings),
    listProblems(db),
    db.select({
      problemId: attempts.problemId, studyDate: attempts.studyDate, outcome: attempts.outcome,
      confidence: attempts.confidence, completedSet: attempts.completedSet, note: attempts.note,
    }).from(attempts).orderBy(asc(attempts.studyDate), asc(attempts.id)),
    db.select().from(sessions).orderBy(asc(sessions.id)),
  ]);
  return {
    startDate: conf[0]?.startDate ?? DEFAULT_START,
    problems: probs,
    attempts: atts,
    sessions: sess.filter((s) => s.endedAt).map((s) => ({ studyDate: s.studyDate, minutes: s.minutes ?? 0 })),
    active: sess.find((s) => !s.endedAt) ?? null,
  };
}

/** Holds one lock for the transaction, so two devices cannot interleave changes. */
const lock = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(4242)`);

export async function setStartDate(db: Db, startDate: string) {
  await db.insert(settings).values({ id: 1, startDate }).onConflictDoUpdate({ target: settings.id, set: { startDate } });
}

// Attempts

export interface NewAttempt {
  problemId: number;
  outcome: Outcome;
  confidence: number;
  note: string | null;
}

/** Returns false when this problem is unknown or already logged today. */
export function logAttempt(db: Db, input: NewAttempt, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const plan = await tx.select({ id: problems.id, day: problems.day, sort: problems.sort }).from(problems);
    const target = plan.find((p) => p.id === input.problemId);
    if (!target) return false;
    const done = new Set((await tx.selectDistinct({ id: attempts.problemId }).from(attempts)).map((a) => a.id));

    const saved = await tx.insert(attempts).values({
      ...input, studyDate: studyDate(now), createdAt: now, completedSet: completesSet(plan, done, input.problemId),
    }).onConflictDoNothing().returning({ id: attempts.id });
    if (saved.length === 0) return false;

    done.add(input.problemId);
    const next = plan.filter((p) => p.day === target.day && !done.has(p.id)).sort(inPlanOrder)[0];
    await tx.update(sessions)
      .set({ focusProblemId: next?.id ?? null, focusStartedAt: next ? now : null })
      .where(and(isNull(sessions.endedAt), eq(sessions.focusProblemId, input.problemId)));
    return true;
  });
}

/** Takes back today's result for a problem. */
export async function undoAttempt(db: Db, problemId: number, now = new Date()) {
  const today = studyDate(now);
  await db.transaction(async (tx) => {
    await lock(tx);
    const gone = await tx.delete(attempts)
      .where(and(eq(attempts.problemId, problemId), eq(attempts.studyDate, today)))
      .returning({ id: attempts.id });
    if (gone.length === 0) return;
    const earlier = await tx.select({ id: attempts.id }).from(attempts).where(eq(attempts.problemId, problemId)).limit(1);
    if (earlier.length > 0) return;
    // The problem is open again, so its plan day is no longer finished.
    const sameDay = tx.select({ id: problems.id }).from(problems)
      .where(eq(problems.day, sql`(select ${problems.day} from ${problems} where ${problems.id} = ${problemId})`));
    await tx.update(attempts).set({ completedSet: false })
      .where(and(eq(attempts.studyDate, today), inArray(attempts.problemId, sameDay)));
  });
}

// Sessions

/**
 * Starts the timer, or moves the running one to another problem. Returns false
 * when a timer from an earlier day has to be settled first.
 */
export function startSession(db: Db, problemId: number | null, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const focus = { focusProblemId: problemId, focusStartedAt: problemId === null ? null : now };
    const [running] = await tx.select().from(sessions).where(isNull(sessions.endedAt));
    if (running && isStale(running, now)) return false;
    if (!running) await tx.insert(sessions).values({ studyDate: studyDate(now), startedAt: now, ...focus });
    else if (problemId !== null && running.focusProblemId !== problemId) {
      await tx.update(sessions).set(focus).where(eq(sessions.id, running.id));
    }
    return true;
  });
}

export type StopResult =
  | { status: "none" }
  | { status: "ask"; elapsed: number }
  | { status: "stopped"; minutes: number };

/** Stops the timer. A very long run needs the real minutes from the user. */
export function stopSession(db: Db, minutes: number | null, now = new Date()): Promise<StopResult> {
  return db.transaction(async (tx): Promise<StopResult> => {
    await lock(tx);
    const [running] = await tx.select().from(sessions).where(isNull(sessions.endedAt));
    if (!running) return { status: "none" };
    const elapsed = Math.max(0, Math.floor((now.getTime() - running.startedAt.getTime()) / 60_000));
    if (minutes === null && elapsed > LONG_SESSION_MIN) return { status: "ask", elapsed };
    const counted = minutes === null ? elapsed : Math.min(Math.max(0, Math.round(minutes)), elapsed);
    await tx.update(sessions)
      .set({ endedAt: now, minutes: counted, focusProblemId: null, focusStartedAt: null })
      .where(eq(sessions.id, running.id));
    return { status: "stopped", minutes: counted };
  });
}

// Plan

async function planMerge(db: Db, rows: ImportRow[]) {
  const [existing, done] = await Promise.all([
    listProblems(db),
    db.selectDistinct({ id: attempts.problemId }).from(attempts),
  ]);
  const attempted = new Set(done.map((d) => d.id));
  return { existing, merge: mergePlan(existing.map((p) => ({ ...p, attempted: attempted.has(p.id) })), rows) };
}

export async function previewImport(db: Db, rows: ImportRow[]) {
  const { existing, merge } = await planMerge(db, rows);
  const title = new Map(existing.map((p) => [p.id, p.title]));
  return {
    add: merge.insert.length,
    update: merge.update.length,
    archive: merge.archive.length,
    remove: merge.remove.map((id) => title.get(id)!),
  };
}

const chunk = <T>(list: T[], size = 500) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export async function applyImport(db: Db, rows: ImportRow[]) {
  await db.transaction(async (tx) => {
    await lock(tx);
    const { merge } = await planMerge(tx, rows);
    if (merge.remove.length) await tx.delete(problems).where(inArray(problems.id, merge.remove));
    if (merge.archive.length) {
      await tx.update(problems).set({ day: 0, dayLabel: "Earlier" }).where(inArray(problems.id, merge.archive));
    }
    // One statement per batch keeps a large re-import fast over the network.
    for (const part of chunk(merge.update)) {
      await tx.insert(problems).values(part.map(({ id, row }) => ({ id, ...row }))).onConflictDoUpdate({
        target: problems.id,
        set: {
          day: sql`excluded.day`, dayLabel: sql`excluded.day_label`, sort: sql`excluded.sort`,
          title: sql`excluded.title`,
          // A list without these columns must not wipe what is already known.
          link: sql`coalesce(excluded.link, ${problems.link})`, topic: sql`coalesce(excluded.topic, ${problems.topic})`,
          difficulty: sql`coalesce(excluded.difficulty, ${problems.difficulty})`, hint: sql`coalesce(excluded.hint, ${problems.hint})`,
        },
      });
    }
    for (const part of chunk(merge.insert)) await tx.insert(problems).values(part);
  });
}

export interface ProblemEdit {
  title: string;
  day: number;
  link: string | null;
  topic: string | null;
  difficulty: string | null;
  hint: string | null;
}

/** Adds a problem when `id` is null, otherwise updates it. */
export async function saveProblem(db: Db, id: number | null, edit: ProblemEdit) {
  await db.transaction(async (tx) => {
    await lock(tx);
    const others = (await listProblems(tx)).filter((p) => p.day === edit.day);
    const dayLabel = others[0]?.dayLabel ?? `Day ${edit.day}`;
    const current = others.find((p) => p.id === id);
    const sort = current?.sort ?? Math.max(-1, ...others.map((p) => p.sort)) + 1;
    const values = { ...edit, dayLabel, sort };
    if (id === null) await tx.insert(problems).values(values);
    else await tx.update(problems).set(values).where(eq(problems.id, id));
  });
}

/** Returns false when the problem has attempts, which are never thrown away. */
export function deleteProblem(db: Db, id: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const used = await tx.select({ id: attempts.id }).from(attempts).where(eq(attempts.problemId, id)).limit(1);
    if (used.length > 0) return false;
    await tx.delete(problems).where(eq(problems.id, id));
    return true;
  });
}

/** Swaps the problems of two plan days. The day names stay where they are. */
export async function swapDays(db: Db, a: number, b: number) {
  await db.transaction(async (tx) => {
    await lock(tx);
    const all = await listProblems(tx);
    const label = (day: number) => all.find((p) => p.day === day)?.dayLabel ?? `Day ${day}`;
    const move = (from: number, to: number) => {
      const ids = all.filter((p) => p.day === from).map((p) => p.id);
      return ids.length ? tx.update(problems).set({ day: to, dayLabel: label(to) }).where(inArray(problems.id, ids)) : null;
    };
    await move(a, b);
    await move(b, a);
  });
}

// Daily choice and push

export async function getSlot(db: Db, date: string): Promise<Slot | null> {
  const [row] = await db.select().from(dailyChoices).where(eq(dailyChoices.studyDate, date));
  return row?.slot ?? null;
}

export async function setSlot(db: Db, date: string, slot: Slot) {
  await db.insert(dailyChoices).values({ studyDate: date, slot })
    .onConflictDoUpdate({ target: dailyChoices.studyDate, set: { slot } });
}

export const listSubscriptions = (db: Db) => db.select().from(pushSubscriptions);

export async function saveSubscription(db: Db, s: { endpoint: string; p256dh: string; auth: string }, now = new Date()) {
  await db.insert(pushSubscriptions).values({ ...s, createdAt: now })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh: s.p256dh, auth: s.auth } });
}

export async function deleteSubscription(db: Db, endpoint: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

/** True for the first caller only, so a repeated cron run sends nothing. */
export async function claimPush(db: Db, date: string, kind: string, now = new Date()): Promise<boolean> {
  const rows = await db.insert(pushLog).values({ studyDate: date, kind, sentAt: now })
    .onConflictDoNothing().returning({ kind: pushLog.kind });
  return rows.length > 0;
}

// Login limits

const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60_000;

export async function loginBlocked(db: Db, ip: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - LOGIN_WINDOW_MS);
  const rows = await db.select({ id: loginAttempts.id }).from(loginAttempts)
    .where(and(eq(loginAttempts.ip, ip), gt(loginAttempts.createdAt, since))).limit(LOGIN_LIMIT);
  return rows.length >= LOGIN_LIMIT;
}

export async function recordLoginFailure(db: Db, ip: string, now = new Date()) {
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, new Date(now.getTime() - 86_400_000)));
  await db.insert(loginAttempts).values({ ip, createdAt: now });
}

/** Everything worth backing up. Leaves out push keys and login records. */
export async function exportAll(db: Db) {
  const [conf, probs, atts, sess, slots] = await Promise.all([
    db.select().from(settings), listProblems(db), db.select().from(attempts),
    db.select().from(sessions), db.select().from(dailyChoices),
  ]);
  return { settings: conf, problems: probs, attempts: atts, sessions: sess, dailyChoices: slots };
}

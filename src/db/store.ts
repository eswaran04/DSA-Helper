import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { completesSet, inPlanOrder } from "@/lib/game/schedule";
import { isStale, LONG_SESSION_MIN } from "@/lib/game/session";
import { studyDate } from "@/lib/game/studyDay";
import type { Attempt, Outcome, Session } from "@/lib/game/types";
import { mergePlan } from "@/lib/import/merge";
import type { ImportRow } from "@/lib/import/parse";
import type { Slot } from "@/lib/push/decide";
import * as schema from "./schema";
import { attempts, dailyChoices, problems, pushLog, pushSubscriptions, sessions, settings } from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Problem = typeof problems.$inferSelect;
export type ActiveSession = typeof sessions.$inferSelect;

// Every function takes the person's ID first and touches only their rows. The ID
// must come from the login, never from the browser.

export const DEFAULT_START = "2027-01-01";

export interface Loaded {
  startDate: string;
  problems: Problem[];
  attempts: (Attempt & { note: string | null })[];
  sessions: Session[];
  active: ActiveSession | null;
}

const owned = { problems: (u: number) => eq(problems.userId, u), attempts: (u: number) => eq(attempts.userId, u), sessions: (u: number) => eq(sessions.userId, u) };
const running = (u: number) => and(owned.sessions(u), isNull(sessions.endedAt));

export const listProblems = (db: Db, user: number) =>
  db.select().from(problems).where(owned.problems(user)).orderBy(asc(problems.day), asc(problems.sort), asc(problems.id));

export async function loadAll(db: Db, user: number): Promise<Loaded> {
  const [conf, probs, atts, sess] = await Promise.all([
    db.select().from(settings).where(eq(settings.userId, user)),
    listProblems(db, user),
    db.select({
      problemId: attempts.problemId, studyDate: attempts.studyDate, outcome: attempts.outcome,
      confidence: attempts.confidence, completedSet: attempts.completedSet, note: attempts.note,
    }).from(attempts).where(owned.attempts(user)).orderBy(asc(attempts.studyDate), asc(attempts.id)),
    db.select().from(sessions).where(owned.sessions(user)).orderBy(asc(sessions.id)),
  ]);
  return {
    startDate: conf[0]?.startDate ?? DEFAULT_START,
    problems: probs,
    attempts: atts,
    sessions: sess.filter((s) => s.endedAt).map((s) => ({ studyDate: s.studyDate, minutes: s.minutes ?? 0 })),
    active: sess.find((s) => !s.endedAt) ?? null,
  };
}

/** Problems with a result, plus those finished before they were tracked here. */
async function finished(db: Db, user: number): Promise<Set<number>> {
  const [logged, before] = await Promise.all([
    db.selectDistinct({ id: attempts.problemId }).from(attempts).where(owned.attempts(user)),
    db.select({ id: problems.id }).from(problems).where(and(owned.problems(user), problems.doneBefore)),
  ]);
  return new Set([...logged, ...before].map((r) => r.id));
}

/** Holds one lock per person for the transaction, so two of their devices cannot interleave changes. */
const lock = (tx: Db, user: number) => tx.execute(sql`select pg_advisory_xact_lock(4242, ${user}::int)`);

export async function setStartDate(db: Db, user: number, startDate: string) {
  await db.insert(settings).values({ userId: user, startDate }).onConflictDoUpdate({ target: settings.userId, set: { startDate } });
}

// Attempts

export interface NewAttempt {
  problemId: number;
  outcome: Outcome;
  confidence: number;
  note: string | null;
}

/** Returns false when this problem is unknown or already logged today. */
export function logAttempt(db: Db, user: number, input: NewAttempt, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const plan = await tx.select({ id: problems.id, day: problems.day, sort: problems.sort }).from(problems).where(owned.problems(user));
    const target = plan.find((p) => p.id === input.problemId);
    if (!target) return false;
    const done = await finished(tx, user);

    const saved = await tx.insert(attempts).values({
      ...input, userId: user, studyDate: studyDate(now), createdAt: now, completedSet: completesSet(plan, done, input.problemId),
    }).onConflictDoNothing().returning({ id: attempts.id });
    if (saved.length === 0) return false;

    done.add(input.problemId);
    const next = plan.filter((p) => p.day === target.day && !done.has(p.id)).sort(inPlanOrder)[0];
    await tx.update(sessions)
      .set({ focusProblemId: next?.id ?? null, focusStartedAt: next ? now : null })
      .where(and(running(user), eq(sessions.focusProblemId, input.problemId)));
    return true;
  });
}

/** Takes back today's result for a problem. */
export async function undoAttempt(db: Db, user: number, problemId: number, now = new Date()) {
  const today = studyDate(now);
  await db.transaction(async (tx) => {
    await lock(tx, user);
    const gone = await tx.delete(attempts)
      .where(and(owned.attempts(user), eq(attempts.problemId, problemId), eq(attempts.studyDate, today)))
      .returning({ id: attempts.id });
    if (gone.length === 0) return;
    if ((await finished(tx, user)).has(problemId)) return;
    // The problem is open again, so its plan day is no longer finished.
    const sameDay = tx.select({ id: problems.id }).from(problems)
      .where(and(owned.problems(user), eq(problems.day, sql`(select p.day from ${problems} p where p.id = ${problemId})`)));
    await tx.update(attempts).set({ completedSet: false })
      .where(and(owned.attempts(user), eq(attempts.studyDate, today), inArray(attempts.problemId, sameDay)));
  });
}

// Sessions

/**
 * Starts the timer, or moves the running one to another problem. Returns false
 * when a timer from an earlier day has to be settled first.
 */
export function startSession(db: Db, user: number, problemId: number | null, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const [active] = await tx.select().from(sessions).where(running(user));
    if (active && isStale(active, now)) return false;
    // A problem that is not this person's counts as no problem at all.
    const [mine] = problemId === null ? [] : await tx.select({ id: problems.id }).from(problems).where(and(owned.problems(user), eq(problems.id, problemId)));
    const focus = { focusProblemId: mine?.id ?? null, focusStartedAt: mine ? now : null };
    if (!active) await tx.insert(sessions).values({ userId: user, studyDate: studyDate(now), startedAt: now, ...focus });
    else if (mine && active.focusProblemId !== mine.id) {
      await tx.update(sessions).set(focus).where(eq(sessions.id, active.id));
    }
    return true;
  });
}

export type StopResult =
  | { status: "none" }
  | { status: "ask"; elapsed: number }
  | { status: "stopped"; minutes: number };

/** Stops the timer. A very long run needs the real minutes from the user. */
export function stopSession(db: Db, user: number, minutes: number | null, now = new Date()): Promise<StopResult> {
  return db.transaction(async (tx): Promise<StopResult> => {
    await lock(tx, user);
    const [active] = await tx.select().from(sessions).where(running(user));
    if (!active) return { status: "none" };
    const elapsed = Math.max(0, Math.floor((now.getTime() - active.startedAt.getTime()) / 60_000));
    if (minutes === null && elapsed > LONG_SESSION_MIN) return { status: "ask", elapsed };
    const counted = minutes === null ? elapsed : Math.min(Math.max(0, Math.round(minutes)), elapsed);
    await tx.update(sessions)
      .set({ endedAt: now, minutes: counted, focusProblemId: null, focusStartedAt: null })
      .where(eq(sessions.id, active.id));
    return { status: "stopped", minutes: counted };
  });
}

// Plan

async function planMerge(db: Db, user: number, rows: ImportRow[]) {
  const [existing, attempted] = await Promise.all([listProblems(db, user), finished(db, user)]);
  return { existing, merge: mergePlan(existing.map((p) => ({ ...p, attempted: attempted.has(p.id) })), rows) };
}

export async function previewImport(db: Db, user: number, rows: ImportRow[]) {
  const { existing, merge } = await planMerge(db, user, rows);
  const title = new Map(existing.map((p) => [p.id, p.title]));
  return {
    add: merge.insert.length,
    update: merge.update.length,
    archive: merge.archive.length,
    remove: merge.remove.map((id) => title.get(id)!),
  };
}

/** New rows need a yes or no. When the list says nothing, that is no. */
const toRow = (row: ImportRow) => ({ ...row, doneBefore: row.doneBefore ?? false });

const chunk = <T>(list: T[], size = 500) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export async function applyImport(db: Db, user: number, rows: ImportRow[]) {
  await db.transaction(async (tx) => {
    await lock(tx, user);
    const { merge } = await planMerge(tx, user, rows);
    if (merge.remove.length) await tx.delete(problems).where(and(owned.problems(user), inArray(problems.id, merge.remove)));
    if (merge.archive.length) {
      await tx.update(problems).set({ day: 0, dayLabel: "Earlier", sprint: null }).where(and(owned.problems(user), inArray(problems.id, merge.archive)));
    }
    // One statement per batch keeps a large re-import fast over the network.
    for (const part of chunk(merge.update)) {
      await tx.insert(problems).values(part.map(({ id, row }) => ({ id, userId: user, ...toRow(row) }))).onConflictDoUpdate({
        target: problems.id,
        setWhere: owned.problems(user),
        set: {
          day: sql`excluded.day`, dayLabel: sql`excluded.day_label`, sort: sql`excluded.sort`,
          title: sql`excluded.title`,
          // A list without these columns must not wipe what is already known.
          link: sql`coalesce(excluded.link, ${problems.link})`, topic: sql`coalesce(excluded.topic, ${problems.topic})`,
          difficulty: sql`coalesce(excluded.difficulty, ${problems.difficulty})`, hint: sql`coalesce(excluded.hint, ${problems.hint})`,
          subject: sql`coalesce(excluded.subject, ${problems.subject})`, sprint: sql`coalesce(excluded.sprint, ${problems.sprint})`,
          // A list with a progress column decides, so choosing the wrong column can be put right.
          ...(part[0].row.doneBefore === null ? {} : { doneBefore: sql`excluded.done_before` }),
        },
      });
    }
    for (const part of chunk(merge.insert)) await tx.insert(problems).values(part.map((row) => ({ ...toRow(row), userId: user })));
  });
}

export interface ProblemEdit {
  title: string;
  day: number;
  link: string | null;
  topic: string | null;
  difficulty: string | null;
  hint: string | null;
  doneBefore: boolean;
}

/** Adds a problem when `id` is null, otherwise updates it. */
export async function saveProblem(db: Db, user: number, id: number | null, edit: ProblemEdit) {
  await db.transaction(async (tx) => {
    await lock(tx, user);
    const all = await listProblems(tx, user);
    const others = all.filter((p) => p.day === edit.day);
    const dayLabel = others[0]?.dayLabel ?? `Day ${edit.day}`;
    const current = all.find((p) => p.id === id);
    const sort = (current?.day === edit.day ? current.sort : undefined) ?? Math.max(-1, ...others.map((p) => p.sort)) + 1;
    const values = { ...edit, dayLabel, sort, sprint: others[0]?.sprint ?? null, subject: current?.subject ?? others[0]?.subject ?? null };
    if (id === null) await tx.insert(problems).values({ ...values, userId: user });
    else await tx.update(problems).set(values).where(and(owned.problems(user), eq(problems.id, id)));
  });
}

/** Returns false when there is no such problem, or it has attempts, which are never thrown away. */
export function deleteProblem(db: Db, user: number, id: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const used = await tx.select({ id: attempts.id }).from(attempts).where(and(owned.attempts(user), eq(attempts.problemId, id))).limit(1);
    if (used.length > 0) return false;
    const gone = await tx.delete(problems).where(and(owned.problems(user), eq(problems.id, id))).returning({ id: problems.id });
    return gone.length > 0;
  });
}

/** Swaps the problems of two plan days. The day names and sprints stay where they are. */
export async function swapDays(db: Db, user: number, a: number, b: number) {
  await db.transaction(async (tx) => {
    await lock(tx, user);
    const all = await listProblems(tx, user);
    const place = (day: number) => {
      const p = all.find((x) => x.day === day);
      return { day, dayLabel: p?.dayLabel ?? `Day ${day}`, sprint: p?.sprint ?? null };
    };
    const move = (from: number, to: number) => {
      const ids = all.filter((p) => p.day === from).map((p) => p.id);
      return ids.length ? tx.update(problems).set(place(to)).where(and(owned.problems(user), inArray(problems.id, ids))) : null;
    };
    await move(a, b);
    await move(b, a);
  });
}

// Daily choice and push

export async function getSlot(db: Db, user: number, date: string): Promise<Slot | null> {
  const [row] = await db.select().from(dailyChoices).where(and(eq(dailyChoices.userId, user), eq(dailyChoices.studyDate, date)));
  return row?.slot ?? null;
}

export async function setSlot(db: Db, user: number, date: string, slot: Slot) {
  await db.insert(dailyChoices).values({ userId: user, studyDate: date, slot })
    .onConflictDoUpdate({ target: [dailyChoices.userId, dailyChoices.studyDate], set: { slot } });
}

export const listSubscriptions = (db: Db, user: number) =>
  db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, user));

/** An endpoint is one browser. Saving it moves that browser to this person, whoever had it before. */
export async function saveSubscription(db: Db, user: number, s: { endpoint: string; p256dh: string; auth: string }, now = new Date()) {
  await db.insert(pushSubscriptions).values({ ...s, userId: user, createdAt: now })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: user, p256dh: s.p256dh, auth: s.auth } });
}

export async function deleteSubscription(db: Db, user: number, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user), eq(pushSubscriptions.endpoint, endpoint)));
}

/** True for the first caller only, so a repeated cron run sends nothing. */
export async function claimPush(db: Db, user: number, date: string, kind: string, now = new Date()): Promise<boolean> {
  const rows = await db.insert(pushLog).values({ userId: user, studyDate: date, kind, sentAt: now })
    .onConflictDoNothing().returning({ kind: pushLog.kind });
  return rows.length > 0;
}

/** Everything worth backing up. Leaves out push keys. */
export async function exportAll(db: Db, user: number) {
  const [conf, probs, atts, sess, slots] = await Promise.all([
    db.select().from(settings).where(eq(settings.userId, user)),
    listProblems(db, user),
    db.select().from(attempts).where(owned.attempts(user)).orderBy(asc(attempts.id)),
    db.select().from(sessions).where(owned.sessions(user)).orderBy(asc(sessions.id)),
    db.select().from(dailyChoices).where(eq(dailyChoices.userId, user)).orderBy(asc(dailyChoices.studyDate)),
  ]);
  return { settings: conf, problems: probs, attempts: atts, sessions: sess, dailyChoices: slots };
}

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { completesSet, inPlanOrder } from "@/lib/game/schedule";
import { isStale, LONG_SESSION_MIN } from "@/lib/game/session";
import { studyDate } from "@/lib/game/studyDay";
import type { Attempt, Outcome, Session } from "@/lib/game/types";
import { mergePlan } from "@/lib/import/merge";
import type { ImportRow } from "@/lib/import/parse";
import type { Slot } from "@/lib/push/decide";
import { problemsIn } from "@/lib/sheets";
import { boardIds } from "./boards";
import { lock } from "./lock";
import * as schema from "./schema";
import { attempts, dailyChoices, problems, pushLog, pushSubscriptions, sessions, settings, sheetItems, sheets } from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Place = Pick<typeof sheetItems.$inferSelect, "day" | "dayLabel" | "sort" | "sprint">;
/** Something to study. Every sheet that holds it shares its results. */
export type Item = Omit<typeof problems.$inferSelect, keyof Place>;
/** An item in its place in one sheet. */
export type Problem = Item & Place;
export type Placement = Place & { sheetId: number; problemId: number };
export type Sheet = Pick<typeof sheets.$inferSelect, "id" | "name" | "active">;
export type ActiveSession = typeof sessions.$inferSelect;

// Every function takes the person's ID first and touches only their rows. The ID
// must come from the login, never from the browser. A sheet's ID may come from the
// browser, so it is always looked up together with the person.

export const DEFAULT_START = "2027-01-01";

export interface Loaded {
  startDate: string;
  /** Everything the person has, whichever sheets hold it. */
  items: Item[];
  sheets: Sheet[];
  placements: Placement[];
  /** The active sheet, in plan order. */
  problems: Problem[];
  attempts: (Attempt & { note: string | null })[];
  sessions: Session[];
  active: ActiveSession | null;
  /** The items that have something on their board. The drawings are loaded one at a time, because they are large. */
  boards: number[];
}

const owned = { problems: (u: number) => eq(problems.userId, u), attempts: (u: number) => eq(attempts.userId, u), sessions: (u: number) => eq(sessions.userId, u) };
const running = (u: number) => and(owned.sessions(u), isNull(sessions.endedAt));

const inSheet = (user: number, sheet: number) => and(eq(sheetItems.userId, user), eq(sheetItems.sheetId, sheet));

export const listSheets = (db: Db, user: number): Promise<Sheet[]> =>
  db.select({ id: sheets.id, name: sheets.name, active: sheets.active }).from(sheets).where(eq(sheets.userId, user)).orderBy(asc(sheets.id));

export const listItems = (db: Db, user: number): Promise<Item[]> =>
  db.select({
    id: problems.id, userId: problems.userId, title: problems.title, link: problems.link, topic: problems.topic,
    difficulty: problems.difficulty, hint: problems.hint, subject: problems.subject, doneBefore: problems.doneBefore,
  }).from(problems).where(owned.problems(user)).orderBy(asc(problems.id));

const listPlacements = (db: Db, user: number): Promise<Placement[]> =>
  db.select({
    sheetId: sheetItems.sheetId, problemId: sheetItems.problemId, day: sheetItems.day,
    dayLabel: sheetItems.dayLabel, sort: sheetItems.sort, sprint: sheetItems.sprint,
  }).from(sheetItems).where(eq(sheetItems.userId, user));

const activeIn = (list: Sheet[]) => list.find((s) => s.active)?.id ?? null;
const activeSheet = async (db: Db, user: number) => activeIn(await listSheets(db, user));
const ownsSheet = async (db: Db, user: number, sheet: number) => (await listSheets(db, user)).some((s) => s.id === sheet);

/** One sheet's items in plan order. The active sheet, unless another is asked for. */
export async function listProblems(db: Db, user: number, sheet?: number): Promise<Problem[]> {
  const [items, placements, active] = await Promise.all([listItems(db, user), listPlacements(db, user), sheet ?? activeSheet(db, user)]);
  return problemsIn({ items, placements }, active);
}

export async function loadAll(db: Db, user: number): Promise<Loaded> {
  const [conf, items, lists, placements, atts, sess, boards] = await Promise.all([
    db.select().from(settings).where(eq(settings.userId, user)),
    listItems(db, user),
    listSheets(db, user),
    listPlacements(db, user),
    db.select({
      problemId: attempts.problemId, studyDate: attempts.studyDate, outcome: attempts.outcome,
      confidence: attempts.confidence, completedSet: attempts.completedSet, note: attempts.note,
    }).from(attempts).where(owned.attempts(user)).orderBy(asc(attempts.studyDate), asc(attempts.id)),
    db.select().from(sessions).where(owned.sessions(user)).orderBy(asc(sessions.id)),
    boardIds(db, user),
  ]);
  return {
    startDate: conf[0]?.startDate ?? DEFAULT_START,
    items, sheets: lists, placements,
    problems: problemsIn({ items, placements }, activeIn(lists)),
    attempts: atts,
    sessions: sess.filter((s) => s.endedAt).map((s) => ({ studyDate: s.studyDate, minutes: s.minutes ?? 0 })),
    active: sess.find((s) => !s.endedAt) ?? null,
    boards,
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
    // A review can come from another sheet, so the item only has to be the person's own.
    const [mine] = await tx.select({ id: problems.id }).from(problems).where(and(owned.problems(user), eq(problems.id, input.problemId)));
    if (!mine) return false;
    const sheet = await activeSheet(tx, user);
    const plan = sheet === null ? [] : await tx.select({ id: sheetItems.problemId, day: sheetItems.day, sort: sheetItems.sort }).from(sheetItems).where(inSheet(user, sheet));
    const done = await finished(tx, user);
    const completedSet = completesSet(plan, done, input.problemId);

    const saved = await tx.insert(attempts).values({
      ...input, userId: user, studyDate: studyDate(now), createdAt: now, completedSet, completedSheetId: completedSet ? sheet : null,
    }).onConflictDoNothing().returning({ id: attempts.id });
    if (saved.length === 0) return false;

    done.add(input.problemId);
    const day = plan.find((p) => p.id === input.problemId)?.day;
    const next = plan.filter((p) => p.day === day && !done.has(p.id)).sort(inPlanOrder)[0];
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
    // The problem is open again, so a day it belonged to is no longer finished. Sheets group
    // items differently, so that is judged by the sheet in which each day was finished.
    const sets = await tx.select({ id: attempts.id, problemId: attempts.problemId, sheet: attempts.completedSheetId }).from(attempts)
      .where(and(owned.attempts(user), eq(attempts.studyDate, today), attempts.completedSet));
    if (sets.length === 0) return;
    const [placements, active] = [await listPlacements(tx, user), await activeSheet(tx, user)];
    const dayOf = (sheet: number | null, id: number) => placements.find((p) => p.sheetId === sheet && p.problemId === id)?.day;
    const reopened = sets.filter((s) => {
      const sheet = s.sheet ?? active;
      const day = dayOf(sheet, problemId);
      return day !== undefined && day === dayOf(sheet, s.problemId);
    });
    if (reopened.length) {
      await tx.update(attempts).set({ completedSet: false, completedSheetId: null })
        .where(and(owned.attempts(user), inArray(attempts.id, reopened.map((s) => s.id))));
    }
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

// Sheets

/** Makes one sheet active. The old one goes first, because the database allows only one at any moment. */
async function activate(tx: Db, user: number, sheet: number) {
  await tx.update(sheets).set({ active: false }).where(and(eq(sheets.userId, user), sheets.active));
  await tx.update(sheets).set({ active: true }).where(and(eq(sheets.userId, user), eq(sheets.id, sheet)));
  // A running timer goes on, but its item may not be part of this sheet.
  await tx.update(sessions).set({ focusProblemId: null, focusStartedAt: null }).where(running(user));
}

/** Returns false when this is not one of the person's sheets. */
export function switchSheet(db: Db, user: number, sheet: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const found = (await listSheets(tx, user)).find((s) => s.id === sheet);
    if (found && !found.active) await activate(tx, user, sheet);
    return found !== undefined;
  });
}

export async function renameSheet(db: Db, user: number, sheet: number, name: string): Promise<boolean> {
  const renamed = await db.update(sheets).set({ name }).where(and(eq(sheets.userId, user), eq(sheets.id, sheet))).returning({ id: sheets.id });
  return renamed.length > 0;
}

/** Deletes a sheet and the open items only it holds, except those with a board. Returns false for the active sheet, unless it is the only one. */
export function deleteSheet(db: Db, user: number, sheet: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const all = await listSheets(tx, user);
    const found = all.find((s) => s.id === sheet);
    if (!found || (found.active && all.length > 1)) return false;
    const { merge } = await planMerge(tx, user, [], sheet);
    await tx.delete(sheets).where(and(eq(sheets.userId, user), eq(sheets.id, sheet)));
    if (merge.remove.length) await tx.delete(problems).where(and(owned.problems(user), inArray(problems.id, merge.remove)));
    return true;
  });
}

// Plan

/** Where an imported list goes: one of the person's sheets, or a new one. */
export type Target = { sheet: number } | { name: string; activate: boolean };

async function planMerge(db: Db, user: number, rows: ImportRow[], sheet: number | null) {
  const [items, placements, done, boards] = await Promise.all([listItems(db, user), listPlacements(db, user), finished(db, user), boardIds(db, user)]);
  const keep = new Set([...done, ...boards]);
  const ids = (list: Placement[]) => new Set(list.map((p) => p.problemId));
  const places = placements.filter((p) => p.sheetId === sheet);
  const here = ids(places), elsewhere = ids(placements.filter((p) => p.sheetId !== sheet));
  const existing = items.map((p) => ({ ...p, keep: keep.has(p.id), here: here.has(p.id), elsewhere: elsewhere.has(p.id) }));
  return { existing, places, merge: mergePlan(existing, rows) };
}

/** Returns null when the sheet to update is not one of the person's. */
export async function previewImport(db: Db, user: number, rows: ImportRow[], target: Target) {
  const sheet = "sheet" in target ? target.sheet : null;
  if (sheet !== null && !(await ownsSheet(db, user, sheet))) return null;
  const { existing, merge } = await planMerge(db, user, rows, sheet);
  const byId = new Map(existing.map((p) => [p.id, p]));
  const update = merge.update.filter((u) => byId.get(u.id)!.here).length;
  return {
    add: merge.insert.length,
    update,
    /** Known already, from another sheet or from earlier work. */
    shared: merge.update.length - update,
    archive: merge.archive.length,
    leave: merge.leave.length,
    remove: merge.remove.map((id) => byId.get(id)!.title),
  };
}

const chunk = <T>(list: T[], size = 500) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Returns the sheet's ID, or null when the sheet to update is not one of the person's. */
export function applyImport(db: Db, user: number, rows: ImportRow[], target: Target, now = new Date()): Promise<number | null> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const all = await listSheets(tx, user);
    let sheet: number;
    if ("sheet" in target) {
      if (!all.some((s) => s.id === target.sheet)) return null;
      sheet = target.sheet;
    } else {
      const [made] = await tx.insert(sheets).values({ userId: user, name: target.name, active: false, createdAt: now }).returning({ id: sheets.id });
      sheet = made.id;
      if (target.activate || all.length === 0) await activate(tx, user, sheet);
    }

    const { existing, places, merge } = await planMerge(tx, user, rows, sheet);
    const byId = new Map(existing.map((p) => [p.id, p]));
    const sprints = new Map(places.map((p) => [p.problemId, p.sprint]));
    // Every row has a place, so the sheet's places are written afresh.
    await tx.delete(sheetItems).where(inSheet(user, sheet));
    if (merge.remove.length) await tx.delete(problems).where(and(owned.problems(user), inArray(problems.id, merge.remove)));

    const details = ({ title, link, topic, difficulty, hint, subject, doneBefore }: ImportRow, id?: number) => {
      const known = id === undefined ? undefined : byId.get(id);
      // A list with a progress column decides, so choosing the wrong column can be put right.
      // It cannot untick what another sheet may have ticked.
      const ticked = doneBefore === null ? known?.doneBefore : doneBefore || (known?.elsewhere && known.doneBefore);
      return { userId: user, title, link, topic, difficulty, hint, subject, doneBefore: ticked ?? false };
    };
    const placed: { id: number; row: ImportRow }[] = [...merge.update];
    // One statement per batch keeps a large re-import fast over the network.
    for (const part of chunk(merge.update)) {
      await tx.insert(problems).values(part.map(({ id, row }) => ({ id, ...details(row, id) }))).onConflictDoUpdate({
        target: problems.id,
        setWhere: owned.problems(user),
        set: {
          title: sql`excluded.title`,
          // A list without these columns must not wipe what is already known.
          link: sql`coalesce(excluded.link, ${problems.link})`, topic: sql`coalesce(excluded.topic, ${problems.topic})`,
          difficulty: sql`coalesce(excluded.difficulty, ${problems.difficulty})`, hint: sql`coalesce(excluded.hint, ${problems.hint})`,
          subject: sql`coalesce(excluded.subject, ${problems.subject})`,
          doneBefore: sql`excluded.done_before`,
        },
      });
    }
    for (const part of chunk(merge.insert)) {
      const added = await tx.insert(problems).values(part.map((row) => details(row))).returning({ id: problems.id });
      placed.push(...added.map(({ id }, i) => ({ id, row: part[i] })));
    }
    for (const part of chunk(placed)) {
      await tx.insert(sheetItems).values(part.map(({ id, row }) => ({
        userId: user, sheetId: sheet, problemId: id, day: row.day, dayLabel: row.dayLabel, sort: row.sort, sprint: row.sprint ?? sprints.get(id) ?? null,
      })));
    }
    return sheet;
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

/**
 * Adds an item to a sheet when `id` is null, otherwise updates it. Its place belongs to this sheet, and its
 * details to every sheet. Returns false when the sheet or the item is not the person's.
 */
export function saveProblem(db: Db, user: number, sheet: number, id: number | null, edit: ProblemEdit): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    if (!(await ownsSheet(tx, user, sheet))) return false;
    const all = await listProblems(tx, user, sheet);
    const others = all.filter((p) => p.day === edit.day);
    const current = all.find((p) => p.id === id);
    const sort = (current?.day === edit.day ? current.sort : undefined) ?? Math.max(-1, ...others.map((p) => p.sort)) + 1;
    const place = { day: edit.day, dayLabel: others[0]?.dayLabel ?? `Day ${edit.day}`, sort, sprint: others[0]?.sprint ?? null };

    const { title, link, topic, difficulty, hint, doneBefore } = edit;
    const details = { title, link, topic, difficulty, hint, doneBefore };
    const subject = others[0]?.subject ?? null;
    const [saved] = id === null
      ? await tx.insert(problems).values({ ...details, subject, userId: user }).returning({ id: problems.id })
      : await tx.update(problems).set({ ...details, subject: sql`coalesce(${problems.subject}, ${subject}::text)` })
        .where(and(owned.problems(user), eq(problems.id, id))).returning({ id: problems.id });
    if (!saved) return false;
    await tx.insert(sheetItems).values({ userId: user, sheetId: sheet, problemId: saved.id, ...place })
      .onConflictDoUpdate({ target: [sheetItems.sheetId, sheetItems.problemId], set: place });
    return true;
  });
}

/**
 * Takes an item out of a sheet, and deletes it once no sheet holds it, unless it is marked done before. The
 * sheet is null for an item that is in none. Results and boards are never thrown away: "board" means it has one,
 * and "kept" that it has results or is not there.
 */
export function deleteProblem(db: Db, user: number, sheet: number | null, id: number): Promise<"deleted" | "kept" | "board"> {
  return db.transaction(async (tx) => {
    await lock(tx, user);
    const used = await tx.select({ id: attempts.id }).from(attempts).where(and(owned.attempts(user), eq(attempts.problemId, id))).limit(1);
    if (used.length > 0) return "kept";
    if ((await boardIds(tx, user)).includes(id)) return "board";
    const held = (await listPlacements(tx, user)).filter((p) => p.problemId === id);
    if (sheet === null ? held.length > 0 : !held.some((p) => p.sheetId === sheet)) return "kept";
    if (sheet !== null) {
      await tx.delete(sheetItems).where(and(inSheet(user, sheet), eq(sheetItems.problemId, id)));
      const [item] = await tx.select({ doneBefore: problems.doneBefore }).from(problems).where(and(owned.problems(user), eq(problems.id, id)));
      if (held.length > 1 || item.doneBefore) return "deleted";
    }
    const gone = await tx.delete(problems).where(and(owned.problems(user), eq(problems.id, id))).returning({ id: problems.id });
    return gone.length > 0 ? "deleted" : "kept";
  });
}

/** Swaps the problems of two days of a sheet. The day names and sprints stay where they are. */
export async function swapDays(db: Db, user: number, sheet: number, a: number, b: number) {
  await db.transaction(async (tx) => {
    await lock(tx, user);
    const all = await listProblems(tx, user, sheet);
    const place = (day: number) => {
      const p = all.find((x) => x.day === day);
      return { day, dayLabel: p?.dayLabel ?? `Day ${day}`, sprint: p?.sprint ?? null };
    };
    const move = (from: number, to: number) => {
      const ids = all.filter((p) => p.day === from).map((p) => p.id);
      return ids.length ? tx.update(sheetItems).set(place(to)).where(and(inSheet(user, sheet), inArray(sheetItems.problemId, ids))) : null;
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
  const [conf, lists, placements, items, atts, sess, slots] = await Promise.all([
    db.select().from(settings).where(eq(settings.userId, user)),
    listSheets(db, user),
    db.select().from(sheetItems).where(eq(sheetItems.userId, user)).orderBy(asc(sheetItems.sheetId), asc(sheetItems.day), asc(sheetItems.sort)),
    listItems(db, user),
    db.select().from(attempts).where(owned.attempts(user)).orderBy(asc(attempts.id)),
    db.select().from(sessions).where(owned.sessions(user)).orderBy(asc(sessions.id)),
    db.select().from(dailyChoices).where(eq(dailyChoices.userId, user)).orderBy(asc(dailyChoices.studyDate)),
  ]);
  return { settings: conf, sheets: lists, sheetItems: placements, problems: items, attempts: atts, sessions: sess, dailyChoices: slots };
}

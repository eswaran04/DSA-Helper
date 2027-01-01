"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import * as store from "@/db/store";
import * as accounts from "@/db/accounts";
import { clearLogin, requireOwner, requireUser } from "@/lib/auth";
import { studyDate } from "@/lib/game/studyDay";
import { isHttpUrl, SHEET_NAME_MAX } from "@/lib/import/parse";
import { broadcast } from "@/lib/push/run";
import { isPushService } from "@/lib/push/services";
import { sendPush } from "@/lib/push/send";

const refreshAll = () => revalidatePath("/", "layout");
const id = z.number().int().positive();
const optional = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const link = optional(2000).refine((v) => v === null || isHttpUrl(v), "The link must start with http:// or https://.");
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** The person comes from their login, never from what the browser sends. */
async function open() {
  const { id: user } = await requireUser();
  return { db: await getDb(), user };
}

/** Study actions wait for the start date, which Settings can move. */
async function openStarted() {
  const { db, user } = await open();
  const { startDate } = await store.loadAll(db, user);
  if (studyDate() < startDate) throw new Error("The plan has not started yet.");
  return { db, user };
}

/** Logs out here, and stops reminders on this device so the next person does not get them. */
export async function logout(endpoint: string | null) {
  const target = z.string().max(2000).nullable().parse(endpoint);
  const { db, user } = await open();
  if (target) await store.deleteSubscription(db, user, target);
  await clearLogin();
  redirect("/login");
}

// Studying

export async function startStudy(problemId: number | null) {
  const target = id.nullable().parse(problemId);
  const { db, user } = await openStarted();
  await store.startSession(db, user, target);
  refreshAll();
}

export async function stopStudy(minutes: number | null): Promise<store.StopResult> {
  const real = z.number().min(0).max(1440).nullable().parse(minutes);
  const { db, user } = await open();
  const result = await store.stopSession(db, user, real);
  if (result.status !== "ask") refreshAll();
  return result;
}

const attemptInput = z.object({
  problemId: id,
  outcome: z.enum(["alone", "hint", "stuck"]),
  confidence: z.number().int().min(1).max(5),
  note: optional(2000),
});

export async function logResult(input: z.input<typeof attemptInput>) {
  const data = attemptInput.parse(input);
  const { db, user } = await openStarted();
  await store.logAttempt(db, user, data);
  refreshAll();
}

export async function undoResult(problemId: number) {
  const target = id.parse(problemId);
  const { db, user } = await open();
  await store.undoAttempt(db, user, target);
  refreshAll();
}

export async function pickSlot(slot: string) {
  const value = z.enum(["afternoon", "evening", "night"]).parse(slot);
  const { db, user } = await open();
  await store.setSlot(db, user, studyDate(), value);
  refreshAll();
}

// Plan

const importRows = z.array(z.object({
  day: z.number().int().min(1).max(5000),
  dayLabel: z.string().min(1).max(60),
  sort: z.number().int().min(0),
  title: z.string().trim().min(1).max(300),
  link, topic: optional(100), difficulty: optional(40), hint: optional(1000),
  subject: optional(60), sprint: z.number().int().min(1).max(9999).nullable(), doneBefore: z.boolean().nullable(),
})).min(1).max(3000);

export type ImportRows = z.input<typeof importRows>;

const SHEET_GONE = "That sheet no longer exists. Reload the page.";
const sheetName = z.string().trim().min(1, "Give the sheet a name.").max(SHEET_NAME_MAX, `Keep the sheet's name under ${SHEET_NAME_MAX + 1} characters.`);
/** A sheet to update, or the name of a new one. */
const importTarget = z.union([z.strictObject({ sheet: id }), z.strictObject({ name: z.string(), activate: z.boolean() })]);

export async function checkImport(rows: ImportRows, target: store.Target) {
  const { db, user } = await open();
  const to = importTarget.parse(target);
  const named = "name" in to ? sheetName.safeParse(to.name) : null;
  if (named?.error) return { ok: false as const, message: named.error.issues[0].message };
  const parsed = importRows.safeParse(rows);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const title = rows[Number(issue.path[0])]?.title;
    return { ok: false as const, message: title ? `"${title.slice(0, 60)}": ${issue.message}` : issue.message };
  }
  const preview = await store.previewImport(db, user, parsed.data, to);
  return preview ? { ok: true as const, ...preview } : { ok: false as const, message: SHEET_GONE };
}

/** Returns the ID of the sheet that now holds the list. */
export async function saveImport(rows: ImportRows, target: store.Target): Promise<number> {
  const { db, user } = await open();
  const to = importTarget.parse(target);
  const sheet = await store.applyImport(db, user, importRows.parse(rows), "name" in to ? { ...to, name: sheetName.parse(to.name) } : to);
  if (sheet === null) throw new Error(SHEET_GONE);
  refreshAll();
  return sheet;
}

export async function switchSheet(sheetId: number): Promise<string | null> {
  const sheet = id.parse(sheetId);
  const { db, user } = await open();
  const found = await store.switchSheet(db, user, sheet);
  refreshAll();
  return found ? null : SHEET_GONE;
}

export async function renameSheet(sheetId: number, name: string): Promise<string | null> {
  const sheet = id.parse(sheetId);
  const { db, user } = await open();
  const named = sheetName.safeParse(name);
  if (!named.success) return named.error.issues[0].message;
  const found = await store.renameSheet(db, user, sheet, named.data);
  refreshAll();
  return found ? null : SHEET_GONE;
}

export async function deleteSheet(sheetId: number): Promise<string | null> {
  const sheet = id.parse(sheetId);
  const { db, user } = await open();
  if (!(await store.listSheets(db, user)).some((s) => s.id === sheet)) return SHEET_GONE;
  const gone = await store.deleteSheet(db, user, sheet);
  refreshAll();
  return gone ? null : "Make another sheet active first, then delete this one.";
}

const problemEdit = z.object({
  title: z.string().trim().min(1, "Give the problem a name.").max(300),
  day: z.number({ error: "The day must be a number." }).int().min(1, "The day must be 1 or more.").max(5000),
  link, topic: optional(100), difficulty: optional(40), hint: optional(1000),
  doneBefore: z.boolean(),
});

export async function saveProblem(sheetId: number, problemId: number | null, edit: z.input<typeof problemEdit>): Promise<string | null> {
  const [sheet, target] = z.tuple([id, id.nullable()]).parse([sheetId, problemId]);
  const { db, user } = await open();
  const parsed = problemEdit.safeParse(edit);
  if (!parsed.success) return parsed.error.issues[0].message;
  const saved = await store.saveProblem(db, user, sheet, target, parsed.data);
  refreshAll();
  return saved ? null : SHEET_GONE;
}

/** The sheet is null for earlier work, which is in no sheet. */
export async function deleteProblem(sheetId: number | null, problemId: number): Promise<string | null> {
  const [sheet, target] = z.tuple([id.nullable(), id]).parse([sheetId, problemId]);
  const { db, user } = await open();
  const result = await store.deleteProblem(db, user, sheet, target);
  refreshAll();
  if (result === "board") return "This problem has a board. Clear the board first, then delete it.";
  return result === "deleted" ? null : "This problem has results, so it stays in your history.";
}

export async function swapDays(sheetId: number, a: number, b: number) {
  const [sheet, ...days] = z.tuple([id, id, id]).parse([sheetId, a, b]);
  const { db, user } = await open();
  await store.swapDays(db, user, sheet, ...days);
  refreshAll();
}

// Settings and push

export async function setStartDate(date: string): Promise<string | null> {
  const { db, user } = await open();
  if (!isDate(date)) return "Pick a valid date.";
  await store.setStartDate(db, user, date);
  refreshAll();
  return null;
}

const subscription = z.object({
  endpoint: z.string().max(2000).refine(isHttpUrl),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** Returns false when the browser uses a push service this app does not send to. */
export async function saveSubscription(input: unknown): Promise<boolean> {
  const { db, user } = await open();
  const s = subscription.parse(input);
  if (!isPushService(s.endpoint)) {
    console.warn("Refused a push service", new URL(s.endpoint).hostname);
    return false;
  }
  await store.saveSubscription(db, user, { endpoint: s.endpoint, ...s.keys });
  refreshAll();
  return true;
}

export async function removeSubscription(endpoint: string) {
  const target = z.string().max(2000).parse(endpoint);
  const { db, user } = await open();
  await store.deleteSubscription(db, user, target);
  refreshAll();
}

export async function sendTest(): Promise<number> {
  const { db, user } = await open();
  return broadcast(db, user, { title: "Reminders work", body: "You will hear from me on study days." }, "test", sendPush);
}

// Owner tools

export async function setSignups(open: boolean) {
  const value = z.boolean().parse(open);
  await requireOwner();
  await accounts.setSignupsOpen(await getDb(), value);
  refreshAll();
}

export async function setBlocked(userId: number, blocked: boolean) {
  const [target, value] = z.tuple([id, z.boolean()]).parse([userId, blocked]);
  await requireOwner();
  await accounts.setBlocked(await getDb(), target, value);
  refreshAll();
}

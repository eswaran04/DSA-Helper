"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import * as store from "@/db/store";
import { clearLogin, loginEnv, requireLogin, setLogin } from "@/lib/auth";
import { studyDate } from "@/lib/game/studyDay";
import { isHttpUrl } from "@/lib/import/parse";
import { broadcast } from "@/lib/push/run";
import { sendPush } from "@/lib/push/send";
import { samePassphrase } from "@/lib/token";

const refreshAll = () => revalidatePath("/", "layout");
const id = z.number().int().positive();
const optional = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const link = optional(2000).refine((v) => v === null || isHttpUrl(v), "The link must start with http:// or https://.");
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

async function open() {
  await requireLogin();
  return getDb();
}

/** Study actions wait for the start date, which Settings can move. */
async function openStarted() {
  const db = await open();
  const { startDate } = await store.loadAll(db);
  if (studyDate() < startDate) throw new Error("The plan has not started yet.");
  return db;
}

// Login

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const given = String(form.get("passphrase") ?? "").slice(0, 500);
  const db = await getDb();
  const ip = (await headers()).get("x-real-ip") ?? "local";
  if (await store.loginBlocked(db, ip)) return "Too many tries. Wait 15 minutes, then try again.";
  if (!samePassphrase(given, loginEnv().passphrase)) {
    await store.recordLoginFailure(db, ip);
    return "That passphrase is not right.";
  }
  await setLogin();
  redirect("/");
}

export async function logout() {
  await clearLogin();
  redirect("/login");
}

// Studying

export async function startStudy(problemId: number | null) {
  const target = id.nullable().parse(problemId);
  const db = await openStarted();
  await store.startSession(db, target);
  refreshAll();
}

export async function stopStudy(minutes: number | null): Promise<store.StopResult> {
  const real = z.number().min(0).max(1440).nullable().parse(minutes);
  const result = await store.stopSession(await open(), real);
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
  await store.logAttempt(await openStarted(), data);
  refreshAll();
}

export async function undoResult(problemId: number) {
  const target = id.parse(problemId);
  await store.undoAttempt(await open(), target);
  refreshAll();
}

export async function pickSlot(slot: string) {
  const value = z.enum(["afternoon", "evening", "night"]).parse(slot);
  await store.setSlot(await open(), studyDate(), value);
  refreshAll();
}

// Plan

const importRows = z.array(z.object({
  day: z.number().int().min(1).max(5000),
  dayLabel: z.string().min(1).max(60),
  sort: z.number().int().min(0),
  title: z.string().trim().min(1).max(300),
  link, topic: optional(100), difficulty: optional(40), hint: optional(1000),
})).min(1).max(3000);

export type ImportRows = z.input<typeof importRows>;

export async function checkImport(rows: ImportRows) {
  const db = await open();
  const parsed = importRows.safeParse(rows);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const title = rows[Number(issue.path[0])]?.title;
    return { ok: false as const, message: title ? `"${title.slice(0, 60)}": ${issue.message}` : issue.message };
  }
  return { ok: true as const, ...(await store.previewImport(db, parsed.data)) };
}

export async function saveImport(rows: ImportRows) {
  const db = await open();
  await store.applyImport(db, importRows.parse(rows));
  refreshAll();
}

const problemEdit = z.object({
  title: z.string().trim().min(1, "Give the problem a name.").max(300),
  day: z.number({ error: "The day must be a number." }).int().min(1, "The day must be 1 or more.").max(5000),
  link, topic: optional(100), difficulty: optional(40), hint: optional(1000),
});

export async function saveProblem(problemId: number | null, edit: z.input<typeof problemEdit>): Promise<string | null> {
  const db = await open();
  const parsed = problemEdit.safeParse(edit);
  if (!parsed.success) return parsed.error.issues[0].message;
  await store.saveProblem(db, id.nullable().parse(problemId), parsed.data);
  refreshAll();
  return null;
}

export async function deleteProblem(problemId: number): Promise<string | null> {
  const target = id.parse(problemId);
  const gone = await store.deleteProblem(await open(), target);
  refreshAll();
  return gone ? null : "This problem has results, so it stays in your history.";
}

export async function swapDays(a: number, b: number) {
  const days = z.tuple([id, id]).parse([a, b]);
  await store.swapDays(await open(), ...days);
  refreshAll();
}

// Settings and push

export async function setStartDate(date: string): Promise<string | null> {
  const db = await open();
  if (!isDate(date)) return "Pick a valid date.";
  await store.setStartDate(db, date);
  refreshAll();
  return null;
}

const subscription = z.object({
  endpoint: z.string().max(2000).refine((v) => v.startsWith("https://") && isHttpUrl(v)),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export async function saveSubscription(input: unknown) {
  const db = await open();
  const s = subscription.parse(input);
  await store.saveSubscription(db, { endpoint: s.endpoint, ...s.keys });
  refreshAll();
}

export async function removeSubscription(endpoint: string) {
  const target = z.string().max(2000).parse(endpoint);
  await store.deleteSubscription(await open(), target);
  refreshAll();
}

export async function sendTest(): Promise<number> {
  const db = await open();
  return broadcast(db, { title: "Reminders work", body: "You will hear from me on study days." }, "test", sendPush);
}

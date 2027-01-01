import { sql } from "drizzle-orm";
import { boolean, customType, date, foreignKey, index, integer, json, pgTable, primaryKey, serial, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import type { BoardElement } from "@/lib/board/scene";

const at = (name: string) => timestamp(name, { withTimezone: true });
const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea", toDriver: (v) => Buffer.from(v) });

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  /** Google's permanent account ID. Empty only until the owner first logs in. */
  googleSub: text("google_sub").unique(),
  email: text("email"),
  name: text("name"),
  isOwner: boolean("is_owner").notNull().default(false),
  blockedAt: at("blocked_at"),
  createdAt: at("created_at").notNull(),
}, (t) => [uniqueIndex("users_one_owner").on(t.isOwner).where(sql`${t.isOwner}`)]);

const owner = () => integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

export const logins = pgTable("logins", {
  /** Only a hash is kept, so a leaked table cannot be used to log in. */
  tokenHash: text("token_hash").primaryKey(),
  userId: owner(),
  expiresAt: at("expires_at").notNull(),
}, (t) => [index("logins_user").on(t.userId)]);

/** One row of switches that apply to everyone. */
export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey(),
  signupsOpen: boolean("signups_open").notNull(),
});

export const settings = pgTable("settings", {
  userId: owner().primaryKey(),
  startDate: date("start_date").notNull(),
});

/** A person's lists. Exactly one is active once they have any. */
export const sheets = pgTable("sheets", {
  id: serial("id").primaryKey(),
  userId: owner(),
  name: text("name").notNull(),
  active: boolean("active").notNull(),
  createdAt: at("created_at").notNull(),
}, (t) => [
  uniqueIndex("sheets_one_active").on(t.userId).where(sql`${t.active}`),
  unique("sheets_user_id_id").on(t.userId, t.id),
]);

/** Everything a person has to study, once each, whichever sheets hold it. */
export const problems = pgTable("problems", {
  id: serial("id").primaryKey(),
  userId: owner(),
  // Places moved to sheet_items. These four, sprint included, are kept unused until a later migration drops them.
  day: integer("day"),
  dayLabel: text("day_label"),
  sort: integer("sort"),
  title: text("title").notNull(),
  link: text("link"),
  topic: text("topic"),
  difficulty: text("difficulty"),
  hint: text("hint"),
  subject: text("subject"),
  sprint: integer("sprint"),
  /** Finished before it was tracked here. Counts as done, but earns nothing. */
  doneBefore: boolean("done_before").notNull().default(false),
}, (t) => [
  index("problems_user_day").on(t.userId, t.day, t.sort),
  // Lets other tables point at a problem together with its owner.
  unique("problems_user_id_id").on(t.userId, t.id),
]);

/** Where a sheet puts an item. An item in no sheet is shown as "Earlier". */
export const sheetItems = pgTable("sheet_items", {
  userId: owner(),
  sheetId: integer("sheet_id").notNull(),
  problemId: integer("problem_id").notNull(),
  day: integer("day").notNull(),
  dayLabel: text("day_label").notNull(),
  sort: integer("sort").notNull(),
  /** Belongs to the plan day, like its label. */
  sprint: integer("sprint"),
}, (t) => [
  primaryKey({ columns: [t.sheetId, t.problemId] }),
  index("sheet_items_user").on(t.userId),
  foreignKey({ name: "sheet_items_own_sheet", columns: [t.userId, t.sheetId], foreignColumns: [sheets.userId, sheets.id] }).onDelete("cascade"),
  foreignKey({ name: "sheet_items_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("restrict"),
]);

export const attempts = pgTable("attempts", {
  id: serial("id").primaryKey(),
  userId: owner(),
  problemId: integer("problem_id").notNull(),
  studyDate: date("study_date").notNull(),
  outcome: text("outcome", { enum: ["alone", "hint", "stuck"] }).notNull(),
  confidence: integer("confidence").notNull(),
  note: text("note"),
  completedSet: boolean("completed_set").notNull(),
  /** The sheet whose day this finished. Empty for results from before there were sheets. */
  completedSheetId: integer("completed_sheet_id"),
  createdAt: at("created_at").notNull(),
}, (t) => [
  uniqueIndex("attempts_once_a_day").on(t.problemId, t.studyDate),
  index("attempts_user").on(t.userId, t.studyDate),
  foreignKey({ name: "attempts_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("restrict"),
  // The migration narrows this to SET NULL (completed_sheet_id), which Drizzle cannot express.
  foreignKey({ name: "attempts_own_sheet", columns: [t.userId, t.completedSheetId], foreignColumns: [sheets.userId, sheets.id] }).onDelete("set null"),
]);

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  userId: owner(),
  studyDate: date("study_date").notNull(),
  startedAt: at("started_at").notNull(),
  endedAt: at("ended_at"),
  minutes: integer("minutes"),
  /** The problem being worked on now, and since when. Drives the stuck ladder. */
  focusProblemId: integer("focus_problem_id"),
  focusStartedAt: at("focus_started_at"),
}, (t) => [
  uniqueIndex("sessions_one_active").on(t.userId).where(sql`${t.endedAt} is null`),
  index("sessions_user").on(t.userId),
  // The migration narrows this to SET NULL (focus_problem_id), which Drizzle cannot express.
  foreignKey({ name: "sessions_own_problem", columns: [t.userId, t.focusProblemId], foreignColumns: [problems.userId, problems.id] }).onDelete("set null"),
]);

export const dailyChoices = pgTable("daily_choices", {
  userId: owner(),
  studyDate: date("study_date").notNull(),
  slot: text("slot", { enum: ["afternoon", "evening", "night"] }).notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.studyDate] })]);

/** One row per browser, so a browser only ever belongs to one person. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  userId: owner(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: at("created_at").notNull(),
}, (t) => [index("push_subscriptions_user").on(t.userId)]);

export const pushLog = pgTable("push_log", {
  userId: owner(),
  studyDate: date("study_date").notNull(),
  kind: text("kind").notNull(),
  sentAt: at("sent_at").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.studyDate, t.kind] })]);

/** One drawing per item. Opening a board creates nothing, and an empty one is deleted. */
export const boards = pgTable("boards", {
  userId: owner(),
  problemId: integer("problem_id").primaryKey(),
  /** New and random on every save, so an old tab can never pass for a current one. */
  version: text("version").notNull(),
  /** Not jsonb, which refuses null characters and half emojis. Pasted text can hold both. */
  elements: json("elements").$type<BoardElement[]>().notNull(),
  background: text("background"),
  updatedAt: at("updated_at").notNull(),
}, (t) => [
  index("boards_user").on(t.userId),
  foreignKey({ name: "boards_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("restrict"),
]);

export const boardImages = pgTable("board_images", {
  userId: owner(),
  problemId: integer("problem_id").notNull(),
  /** Excalidraw's ID, a hash of what is in the image. */
  fileId: text("file_id").notNull(),
  mimeType: text("mime_type").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: at("created_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.problemId, t.fileId] }),
  index("board_images_user").on(t.userId),
  // An upload that never reached a board must not keep its item from being deleted.
  foreignKey({ name: "board_images_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("cascade"),
]);

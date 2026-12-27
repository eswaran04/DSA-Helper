import { sql } from "drizzle-orm";
import { boolean, date, foreignKey, index, integer, pgTable, primaryKey, serial, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true });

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

export const problems = pgTable("problems", {
  id: serial("id").primaryKey(),
  userId: owner(),
  /** Place in the plan. 0 holds attempted problems that a later import dropped. */
  day: integer("day").notNull(),
  dayLabel: text("day_label").notNull(),
  sort: integer("sort").notNull(),
  title: text("title").notNull(),
  link: text("link"),
  topic: text("topic"),
  difficulty: text("difficulty"),
  hint: text("hint"),
  subject: text("subject"),
  /** Belongs to the plan day, like its label. */
  sprint: integer("sprint"),
  /** Finished before it was tracked here. Counts as done, but earns nothing. */
  doneBefore: boolean("done_before").notNull().default(false),
}, (t) => [
  index("problems_user_day").on(t.userId, t.day, t.sort),
  // Lets other tables point at a problem together with its owner.
  unique("problems_user_id_id").on(t.userId, t.id),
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
  createdAt: at("created_at").notNull(),
}, (t) => [
  uniqueIndex("attempts_once_a_day").on(t.problemId, t.studyDate),
  index("attempts_user").on(t.userId, t.studyDate),
  foreignKey({ name: "attempts_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("restrict"),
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

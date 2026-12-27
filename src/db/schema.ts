import { sql } from "drizzle-orm";
import { boolean, date, index, integer, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true });

export const settings = pgTable("settings", {
  id: integer("id").primaryKey(),
  startDate: date("start_date").notNull(),
});

export const problems = pgTable("problems", {
  id: serial("id").primaryKey(),
  /** Place in the plan. 0 holds attempted problems that a later import dropped. */
  day: integer("day").notNull(),
  dayLabel: text("day_label").notNull(),
  sort: integer("sort").notNull(),
  title: text("title").notNull(),
  link: text("link"),
  topic: text("topic"),
  difficulty: text("difficulty"),
  hint: text("hint"),
}, (t) => [index("problems_day").on(t.day, t.sort)]);

export const attempts = pgTable("attempts", {
  id: serial("id").primaryKey(),
  problemId: integer("problem_id").notNull().references(() => problems.id, { onDelete: "restrict" }),
  studyDate: date("study_date").notNull(),
  outcome: text("outcome", { enum: ["alone", "hint", "stuck"] }).notNull(),
  confidence: integer("confidence").notNull(),
  note: text("note"),
  completedSet: boolean("completed_set").notNull(),
  createdAt: at("created_at").notNull(),
}, (t) => [uniqueIndex("attempts_once_a_day").on(t.problemId, t.studyDate)]);

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  studyDate: date("study_date").notNull(),
  startedAt: at("started_at").notNull(),
  endedAt: at("ended_at"),
  minutes: integer("minutes"),
  /** The problem being worked on now, and since when. Drives the stuck ladder. */
  focusProblemId: integer("focus_problem_id").references(() => problems.id, { onDelete: "set null" }),
  focusStartedAt: at("focus_started_at"),
}, (t) => [uniqueIndex("sessions_one_active").on(sql`(${t.endedAt} is null)`).where(sql`${t.endedAt} is null`)]);

export const dailyChoices = pgTable("daily_choices", {
  studyDate: date("study_date").primaryKey(),
  slot: text("slot", { enum: ["afternoon", "evening", "night"] }).notNull(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: at("created_at").notNull(),
});

export const pushLog = pgTable("push_log", {
  studyDate: date("study_date").notNull(),
  kind: text("kind").notNull(),
  sentAt: at("sent_at").notNull(),
}, (t) => [primaryKey({ columns: [t.studyDate, t.kind] })]);

export const loginAttempts = pgTable("login_attempts", {
  id: serial("id").primaryKey(),
  ip: text("ip").notNull(),
  createdAt: at("created_at").notNull(),
}, (t) => [index("login_attempts_ip").on(t.ip, t.createdAt)]);

import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const run = async (pg: PGlite, file: string) => {
  for (const part of readFileSync(`drizzle/${file}.sql`, "utf8").split("--> statement-breakpoint")) await pg.exec(part);
};
const rows = async (pg: PGlite, sql: string) => (await pg.query(sql)).rows;

describe("moving one person's data to accounts", () => {
  let pg: PGlite;
  beforeAll(async () => {
    pg = new PGlite();
    await run(pg, "0000_init");
    await pg.exec(`
      insert into settings values (1, '2027-01-05');
      insert into problems (day, day_label, sort, title, link) values (1, 'Day 1', 0, 'A', 'https://x.com/a'), (1, 'Day 1', 1, 'B', null);
      insert into attempts (problem_id, study_date, outcome, confidence, note, completed_set, created_at) values (1, '2027-01-05', 'stuck', 2, 'hmm', false, now());
      insert into sessions (study_date, started_at, ended_at, minutes) values ('2027-01-05', now(), now(), 42);
      insert into sessions (study_date, started_at, focus_problem_id, focus_started_at) values ('2027-01-06', now(), 2, now());
      insert into daily_choices values ('2027-01-06', 'night');
      insert into push_subscriptions values ('https://push/1', 'k', 'a', now());
      insert into push_log values ('2027-01-05', 'risk', now());
    `);
    await run(pg, "0001_accounts");
  });

  it("gives every row to one unclaimed owner", async () => {
    expect(await rows(pg, "select id, google_sub, email, is_owner from users")).toEqual([{ id: 1, google_sub: null, email: null, is_owner: true }]);
    for (const [table, n] of Object.entries({ settings: 1, problems: 2, attempts: 1, sessions: 2, daily_choices: 1, push_subscriptions: 1, push_log: 1 })) {
      expect(await rows(pg, `select count(*)::int as n from ${table} where user_id = 1`), table).toEqual([{ n }]);
    }
  });
  it("keeps the values", async () => {
    expect(await rows(pg, "select start_date::text from settings")).toEqual([{ start_date: "2027-01-05" }]);
    expect(await rows(pg, "select outcome, note, confidence from attempts")).toEqual([{ outcome: "stuck", note: "hmm", confidence: 2 }]);
    expect(await rows(pg, "select minutes from sessions where ended_at is not null")).toEqual([{ minutes: 42 }]);
  });
  it("starts with sign-ups closed", async () => {
    expect(await rows(pg, "select signups_open from app_settings")).toEqual([{ signups_open: false }]);
  });
  it("lets the database refuse links between two people's rows", async () => {
    await pg.exec("insert into users (google_sub, created_at) values ('x', now())");
    await expect(pg.exec("insert into attempts (user_id, problem_id, study_date, outcome, confidence, completed_set, created_at) values (2, 2, '2027-01-07', 'alone', 3, false, now())")).rejects.toThrow(/attempts_own_problem/);
    await expect(pg.exec("insert into sessions (user_id, study_date, started_at, focus_problem_id) values (2, '2027-01-07', now(), 2)")).rejects.toThrow(/sessions_own_problem/);
    await expect(pg.exec("insert into users (is_owner, created_at) values (true, now())")).rejects.toThrow(/users_one_owner/);
  });
  it("clears only the current problem when it is deleted", async () => {
    await pg.exec("delete from problems where id = 2");
    expect(await rows(pg, "select user_id, focus_problem_id from sessions where ended_at is null")).toEqual([{ user_id: 1, focus_problem_id: null }]);
  });
  it("gives each person their own running timer", async () => {
    await pg.exec("insert into sessions (user_id, study_date, started_at) values (2, '2027-01-07', now())");
    await expect(pg.exec("insert into sessions (user_id, study_date, started_at) values (2, '2027-01-07', now())")).rejects.toThrow(/sessions_one_active/);
  });
});

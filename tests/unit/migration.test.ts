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

describe("moving each plan into a sheet", () => {
  let pg: PGlite;
  beforeAll(async () => {
    pg = new PGlite();
    for (const file of ["0000_init", "0001_accounts", "0002_sheet"]) await run(pg, file);
    // Person 1 has a plan with one item dropped by an earlier import. Person 2 has nothing, and person 3 has one item.
    await pg.exec(`
      insert into users (google_sub, created_at) values ('two', now()), ('three', now());
      insert into problems (user_id, day, day_label, sort, title, sprint) values
        (1, 0, 'Earlier', 0, 'Dropped', null), (1, 1, 'Day 1', 0, 'A', 4), (1, 2, 'Day 2', 1, 'B', 5), (3, 7, 'Day 7', 2, 'C', null);
      insert into attempts (user_id, problem_id, study_date, outcome, confidence, completed_set, created_at) values (1, 2, '2027-01-01', 'alone', 4, true, now());
    `);
    await run(pg, "0003_sheets");
  });

  it("gives one active sheet to each person with a plan", async () => {
    expect(await rows(pg, "select user_id, name, active from sheets order by user_id")).toEqual([
      { user_id: 1, name: "My plan", active: true }, { user_id: 3, name: "My plan", active: true },
    ]);
  });
  it("keeps every place, and leaves dropped items out of the sheet", async () => {
    expect(await rows(pg, `select p.title, i.user_id, i.day, i.day_label, i.sort, i.sprint from sheet_items i join problems p on p.id = i.problem_id order by p.id`)).toEqual([
      { title: "A", user_id: 1, day: 1, day_label: "Day 1", sort: 0, sprint: 4 },
      { title: "B", user_id: 1, day: 2, day_label: "Day 2", sort: 1, sprint: 5 },
      { title: "C", user_id: 3, day: 7, day_label: "Day 7", sort: 2, sprint: null },
    ]);
    expect(await rows(pg, "select count(*)::int as n from problems")).toEqual([{ n: 4 }]);
    expect(await rows(pg, "select completed_set, completed_sheet_id from attempts")).toEqual([{ completed_set: true, completed_sheet_id: null }]);
  });
  it("refuses a second active sheet and links between two people", async () => {
    await expect(pg.exec("insert into sheets (user_id, name, active, created_at) values (1, 'Two', true, now())")).rejects.toThrow(/sheets_one_active/);
    await expect(pg.exec("insert into sheet_items (user_id, sheet_id, problem_id, day, day_label, sort) values (1, 1, 4, 1, 'Day 1', 0)")).rejects.toThrow(/sheet_items_own_problem/);
    await expect(pg.exec("insert into sheet_items (user_id, sheet_id, problem_id, day, day_label, sort) values (1, 2, 1, 1, 'Day 1', 0)")).rejects.toThrow(/sheet_items_own_sheet/);
    await expect(pg.exec("update attempts set completed_sheet_id = 2")).rejects.toThrow(/attempts_own_sheet/);
  });
  it("refuses to delete an item that a sheet holds", async () => {
    await expect(pg.exec("delete from problems where id = 3")).rejects.toThrow(/sheet_items_own_problem/);
  });
  it("lets go of a deleted sheet without losing items or results", async () => {
    await pg.exec("update attempts set completed_sheet_id = 1; delete from sheets where id = 1");
    expect(await rows(pg, "select count(*)::int as n from sheet_items where user_id = 1")).toEqual([{ n: 0 }]);
    expect(await rows(pg, "select user_id, completed_set, completed_sheet_id from attempts")).toEqual([{ user_id: 1, completed_set: true, completed_sheet_id: null }]);
    expect(await rows(pg, "select count(*)::int as n from problems where user_id = 1")).toEqual([{ n: 3 }]);
  });
});

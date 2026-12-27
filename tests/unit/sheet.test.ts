import { beforeEach, describe, expect, it } from "vitest";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import { buildRows, guessMapping, parseTable, progressColumns } from "@/lib/import/parse";
import { buildOverview } from "@/lib/overview";
import { isLesson, subjectOf, topicsOf } from "@/lib/subjects";
import { emptyDb } from "./testDb";

const SHEET = `Name,Url,Subject,Difficulty,Topics,Sprint,Day,Asha,Ravi
Linear Search,https://x.org/practice/dsa/linear-search,dsa,Basic,Arrays,1,1,Completed,Completed
Java Basics,https://x.org/learning/dsa/java-basics,oops,,,1,1,Yet to be taken,Completed
Two Sum,https://x.org/practice/dsa/two-sum,dsa,Basic,Hashing | Arrays,1,2,Yet to be taken,Completed
3 Sum,https://x.org/practice/dsa/3-sum,dsa,Core,Arrays,1,2,Yet to be taken,Yet to be taken
Process Basics,https://x.org/learning/core-subject/process-basics,operating-system,,,2,3,Yet to be taken,Yet to be taken`;
const table = parseTable(SHEET);
const RAVI = 8;
const rows = (done?: number) => buildRows(table.rows, { ...guessMapping(table.headers), done }).rows;
const T = new Date("2027-01-01T19:00:00+05:30");
const ME = 1;
let db: Db;
beforeEach(async () => { db = await emptyDb(); });
const view = async (keepGoing = false) => buildOverview(await store.loadAll(db, ME), "2027-01-01", keepGoing);
const idOf = async (title: string) => (await store.listProblems(db, ME)).find((p) => p.title === title)!.id;
const log = async (title: string) => store.logAttempt(db, ME, { problemId: await idOf(title), outcome: "alone", confidence: 4, note: null }, T);

describe("reading a shared sheet", () => {
  it("matches subject and sprint, and asks whose progress column to use", () => {
    const m = guessMapping(table.headers);
    expect(m).toMatchObject({ subject: 2, sprint: 5, day: 6 });
    expect(m.done).toBeUndefined();
    expect(progressColumns(table)).toEqual([7, 8]);
    expect(rows()[0]).toMatchObject({ subject: "dsa", sprint: 1, doneBefore: null });
    expect(rows(RAVI).map((r) => r.doneBefore)).toEqual([true, true, true, false, false]);
  });
  it("knows subjects, lessons and topic lists", () => {
    expect(["operating-system", "OOPS", "dbms", "System Design", null].map((s) => subjectOf(s).key)).toEqual(["os", "oop", "db", "sd", "dsa"]);
    expect(subjectOf("machine-learning")).toMatchObject({ key: "other", name: "Machine learning" });
    expect(isLesson("https://x.org/learning/dsa/theory")).toBe(true);
    expect(isLesson("https://x.org/practice/dsa/theory")).toBe(false);
    expect(isLesson(null)).toBe(false);
    expect(topicsOf("Hashing | Arrays")).toEqual(["Hashing", "Arrays"]);
  });
});

describe("work finished before the app", () => {
  it("is skipped by the plan and counted as done, without XP or a streak", async () => {
    await store.applyImport(db, ME, rows(RAVI));
    const o = await view();
    expect(o.plan).toMatchObject({ state: "active", day: 2 });
    expect(o.plan.problems.map((p) => p.title)).toEqual(["3 Sum"]);
    expect([o.done.size, o.xp.total, o.streak.totalDays]).toEqual([3, 0, 0]);
    expect(o.subjects.map((s) => [s.subject.key, s.done, s.total])).toEqual([["dsa", 2, 3], ["oop", 1, 1], ["os", 0, 1]]);
    expect(o.topics).toEqual([{ name: "Arrays", done: 2, total: 3 }, { name: "Hashing", done: 1, total: 1 }]);
  });
  it("lets the last open item finish the day", async () => {
    await store.applyImport(db, ME, rows(RAVI));
    await log("3 Sum");
    expect((await store.loadAll(db, ME)).attempts[0].completedSet).toBe(true);
    expect((await view()).plan).toMatchObject({ state: "setDone", day: 2 });
  });
  it("can be corrected by importing with another column, but not wiped by a list without one", async () => {
    await store.applyImport(db, ME, rows(RAVI));
    await store.applyImport(db, ME, rows());
    expect((await view()).done.size).toBe(3);
    await store.applyImport(db, ME, rows(7));
    expect((await view()).done.size).toBe(1);
  });
  it("is kept when a later list drops it", async () => {
    await store.applyImport(db, ME, rows(RAVI));
    const preview = await store.previewImport(db, ME, rows().slice(3));
    expect(preview).toMatchObject({ add: 0, update: 2, archive: 3, remove: [] });
  });
});

describe("sprints", () => {
  it("fill in on a plan imported before they existed", async () => {
    await store.applyImport(db, ME, rows().map((r) => ({ ...r, subject: null, sprint: null })));
    await log("Two Sum");
    expect(await store.previewImport(db, ME, rows())).toMatchObject({ add: 0, update: 5, archive: 0, remove: [] });
    await store.applyImport(db, ME, rows());
    expect((await store.listProblems(db, ME)).map((p) => p.sprint)).toEqual([1, 1, 1, 1, 2]);
    expect((await store.loadAll(db, ME)).attempts).toHaveLength(1);
  });
  it("stay with the day when two days swap", async () => {
    await store.applyImport(db, ME, rows());
    await store.swapDays(db, ME, 2, 3);
    const all = await store.listProblems(db, ME);
    expect(all.find((p) => p.title === "Process Basics")).toMatchObject({ day: 2, dayLabel: "Day 2", sprint: 1 });
    expect(all.find((p) => p.title === "3 Sum")).toMatchObject({ day: 3, dayLabel: "Day 3", sprint: 2 });
  });
});

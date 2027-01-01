import { beforeEach, describe, expect, it } from "vitest";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import { phoneStatus } from "@/lib/phoneStatus";
import { emptyDb, importList } from "./testDb";

const OWNER = 1;
const noon = new Date("2027-01-04T12:00:00+05:30");
let db: Db;

/** Adds items to the owner's plan and returns their IDs. */
async function plan(...items: { day: number; title: string; doneBefore?: boolean }[]) {
  await importList(db, OWNER, items.map((p, sort) => ({
    dayLabel: `Day ${p.day}`, sort, link: `https://x.com/${sort}`, difficulty: "Basic", topic: null, hint: null, subject: null, sprint: null, doneBefore: null, ...p,
  })));
  return (await store.listProblems(db, OWNER)).map((p) => p.id);
}
const finish = (problemId: number, at = noon) => store.logAttempt(db, OWNER, { problemId, outcome: "alone", confidence: 3, note: null }, at);
const status = async (at = noon) => phoneStatus(await store.loadAll(db, OWNER), at);

beforeEach(async () => {
  db = await emptyDb();
  await store.setStartDate(db, OWNER, "2027-01-01");
});

describe("phoneStatus", () => {
  it("blocks while the day's set is open, and lists what is left", async () => {
    await plan({ day: 1, title: "Two Sum" }, { day: 2, title: "Later" });
    expect(await status()).toEqual({
      studyDate: "2027-01-04", startDate: "2027-01-01", resetsAt: "2027-01-05T03:00:00+05:30",
      state: "pending", blocked: true, streak: 0,
      problems: [{ title: "Two Sum", link: "https://x.com/0", difficulty: "Basic", done: false }],
    });
  });
  it("stays blocked with one of two items done", async () => {
    const [first] = await plan({ day: 1, title: "A" }, { day: 1, title: "B" });
    await finish(first);
    const s = await status();
    expect(s).toMatchObject({ state: "pending", blocked: true });
    expect(s.problems.map((p) => p.done)).toEqual([true, false]);
  });
  it("stays blocked after an hour on the timer", async () => {
    await plan({ day: 1, title: "A" });
    await store.startSession(db, OWNER, null, new Date("2027-01-04T10:00:00+05:30"));
    await store.stopSession(db, OWNER, null, new Date("2027-01-04T11:10:00+05:30"));
    expect(await status()).toMatchObject({ state: "pending", blocked: true });
  });
  it("opens once the whole set is done", async () => {
    const ids = await plan({ day: 1, title: "A" }, { day: 1, title: "B" }, { day: 2, title: "C" });
    await finish(ids[0]);
    await finish(ids[1]);
    expect(await status()).toMatchObject({ state: "done", blocked: false, streak: 1 });
  });
  it("stays open after starting the next set early", async () => {
    const ids = await plan({ day: 1, title: "A" }, { day: 2, title: "B" }, { day: 2, title: "C" });
    await finish(ids[0]);
    await finish(ids[1]);
    expect(await status()).toMatchObject({ state: "done", blocked: false });
  });
  it("blocks again when the last result is undone", async () => {
    const [only] = await plan({ day: 1, title: "A" });
    await finish(only);
    await store.undoAttempt(db, OWNER, only, noon);
    expect(await status()).toMatchObject({ state: "pending", blocked: true });
  });
  it("starts a new day at 3 am India time", async () => {
    const [first] = await plan({ day: 1, title: "A" }, { day: 2, title: "B" });
    await finish(first);
    expect(await status(new Date("2027-01-05T02:59:00+05:30"))).toMatchObject({ studyDate: "2027-01-04", state: "done", resetsAt: "2027-01-05T03:00:00+05:30" });
    expect(await status(new Date("2027-01-05T03:00:00+05:30"))).toMatchObject({ studyDate: "2027-01-05", state: "pending", resetsAt: "2027-01-06T03:00:00+05:30" });
  });
  it("never blocks before the start date", async () => {
    await plan({ day: 1, title: "A" });
    await store.setStartDate(db, OWNER, "2027-01-05");
    expect(await status()).toMatchObject({ state: "notStarted", blocked: false, startDate: "2027-01-05" });
  });
  it("never blocks without a plan", async () => {
    expect(await status()).toMatchObject({ state: "empty", blocked: false, problems: [] });
  });
  it("never blocks when the plan has nothing left", async () => {
    await plan({ day: 1, title: "A", doneBefore: true });
    expect(await status()).toMatchObject({ state: "allDone", blocked: false });
  });
});

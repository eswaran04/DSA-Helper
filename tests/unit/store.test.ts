import { beforeEach, describe, expect, it } from "vitest";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import type { ImportRow } from "@/lib/import/parse";
import { activeSheet, emptyDb, importList, previewList } from "./testDb";

/** The owner. A second person is covered in isolation.test.ts. */
const ME = 1;
let db: Db;
beforeEach(async () => {
  db = await emptyDb();
});

const ist = (s: string) => new Date(`${s}+05:30`);
const row = (day: number, title: string): ImportRow =>
  ({ day, dayLabel: `Day ${day}`, sort: 0, title, link: null, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null });
const T = ist("2027-01-01T19:00:00");
const log = (problemId: number, now = T, outcome: "alone" | "hint" | "stuck" = "alone") =>
  store.logAttempt(db, ME, { problemId, outcome, confidence: 3, note: null }, now);
const seed = async () => {
  await importList(db, ME, [row(1, "A"), row(1, "B"), row(2, "C")]);
  const p = await store.listProblems(db, ME);
  return Object.fromEntries(p.map((x) => [x.title, x.id])) as Record<string, number>;
};

describe("attempts", () => {
  it("logs once per problem per study day", async () => {
    const id = await seed();
    expect(await log(id.A)).toBe(true);
    expect(await log(id.A, T, "stuck")).toBe(false);
    expect((await store.loadAll(db, ME)).attempts).toHaveLength(1);
  });
  it("marks the attempt that finishes a set, and undo clears it", async () => {
    const id = await seed();
    await log(id.A);
    await log(id.B);
    const flags = async () => Object.fromEntries((await store.loadAll(db, ME)).attempts.map((a) => [a.problemId, a.completedSet]));
    expect(await flags()).toEqual({ [id.A]: false, [id.B]: true });
    await store.undoAttempt(db, ME, id.A, T);
    expect(await flags()).toEqual({ [id.B]: false });
  });
  it("undo leaves earlier days alone", async () => {
    const id = await seed();
    await log(id.A);
    await store.undoAttempt(db, ME, id.A, ist("2027-01-02T19:00:00"));
    expect((await store.loadAll(db, ME)).attempts).toHaveLength(1);
  });
  it("rejects an unknown problem", async () => {
    expect(await log(999)).toBe(false);
  });
});

describe("sessions", () => {
  it("keeps one running session across devices", async () => {
    const id = await seed();
    await store.startSession(db, ME, id.A, T);
    await store.startSession(db, ME, id.B, ist("2027-01-01T19:05:00"));
    const { active } = await store.loadAll(db, ME);
    expect(active).toMatchObject({ focusProblemId: id.B, startedAt: T });
  });
  it("moves on to the next open problem after a result", async () => {
    const id = await seed();
    await store.startSession(db, ME, id.A, T);
    const later = ist("2027-01-01T19:20:00");
    await log(id.A, later);
    expect((await store.loadAll(db, ME)).active).toMatchObject({ focusProblemId: id.B, focusStartedAt: later });
    await log(id.B, later);
    expect((await store.loadAll(db, ME)).active).toMatchObject({ focusProblemId: null });
  });
  it("counts whole minutes on stop", async () => {
    await store.startSession(db, ME, null, T);
    expect(await store.stopSession(db, ME, null, ist("2027-01-01T19:42:30"))).toEqual({ status: "stopped", minutes: 42 });
    expect((await store.loadAll(db, ME)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 42 }]);
    expect(await store.stopSession(db, ME, null, T)).toEqual({ status: "none" });
  });
  it("asks for real minutes after 90, and never accepts more than elapsed", async () => {
    await store.startSession(db, ME, null, T);
    const late = ist("2027-01-01T21:00:00");
    expect(await store.stopSession(db, ME, null, late)).toEqual({ status: "ask", elapsed: 120 });
    expect(await store.stopSession(db, ME, 500, late)).toEqual({ status: "stopped", minutes: 120 });
  });
  it("does not reuse a timer left running since an earlier day", async () => {
    const id = await seed();
    await store.startSession(db, ME, id.A, T);
    const nextDay = ist("2027-01-02T19:00:00");
    expect(await store.startSession(db, ME, id.B, nextDay)).toBe(false);
    expect((await store.loadAll(db, ME)).active).toMatchObject({ focusProblemId: id.A, startedAt: T });
    await store.stopSession(db, ME, 40, nextDay);
    expect(await store.startSession(db, ME, id.B, nextDay)).toBe(true);
    expect((await store.loadAll(db, ME)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 40 }]);
  });
  it("keeps a session going past 3 am", async () => {
    const id = await seed();
    await store.startSession(db, ME, id.A, ist("2027-01-02T02:50:00"));
    expect(await store.startSession(db, ME, id.B, ist("2027-01-02T03:10:00"))).toBe(true);
  });
  it("credits a session that crosses 3 am to the day it began", async () => {
    await store.startSession(db, ME, null, ist("2027-01-02T02:50:00"));
    await store.stopSession(db, ME, null, ist("2027-01-02T03:30:00"));
    expect((await store.loadAll(db, ME)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 40 }]);
  });
});

describe("import", () => {
  it("re-import keeps progress, archives dropped work, removes only open problems", async () => {
    const id = await seed();
    await log(id.A);
    await log(id.B);
    const rows = [row(1, "New"), row(2, "a")];
    expect(await previewList(db, ME, rows)).toMatchObject({ add: 1, update: 1, archive: 1, remove: ["C"] });
    await importList(db, ME, rows);
    expect((await store.listProblems(db, ME)).map((p) => [p.day, p.title])).toEqual([[1, "New"], [2, "a"]]);
    const all = await store.listItems(db, ME);
    expect(all.find((p) => p.id === id.A)).toMatchObject({ title: "a" });
    expect(all.find((p) => p.id === id.B)).toMatchObject({ title: "B" });
    expect(all.some((p) => p.title === "C")).toBe(false);
    expect((await store.loadAll(db, ME)).attempts).toHaveLength(2);
  });
  it("keeps details that the new list leaves out", async () => {
    const full = { ...row(1, "A"), link: "https://x.com/a", topic: "Arrays", difficulty: "Easy", hint: "Hash it" };
    await importList(db, ME, [full]);
    await importList(db, ME, [{ ...row(3, "A"), topic: "Hashing" }]);
    expect((await store.listProblems(db, ME))[0]).toMatchObject({
      day: 3, link: "https://x.com/a", topic: "Hashing", difficulty: "Easy", hint: "Hash it",
    });
  });
  it("can add more problems after a re-import", async () => {
    await seed();
    await importList(db, ME, [row(1, "A"), row(1, "B"), row(2, "C"), row(3, "D")]);
    expect(await store.listProblems(db, ME)).toHaveLength(4);
  });
});

describe("plan edits", () => {
  it("refuses to delete a problem with attempts", async () => {
    const id = await seed();
    await log(id.A);
    expect(await store.deleteProblem(db, ME, await activeSheet(db, ME), id.A)).toBe("kept");
    expect(await store.deleteProblem(db, ME, await activeSheet(db, ME), id.C)).toBe("deleted");
  });
  it("swaps two plan days", async () => {
    await seed();
    await store.swapDays(db, ME, (await activeSheet(db, ME))!, 1, 2);
    const p = await store.listProblems(db, ME);
    expect(p.map((x) => [x.title, x.day])).toEqual([["C", 1], ["A", 2], ["B", 2]]);
  });
});

describe("push records", () => {
  it("claims a push once per day and kind", async () => {
    expect(await store.claimPush(db, ME, "2027-01-01", "risk", T)).toBe(true);
    expect(await store.claimPush(db, ME, "2027-01-01", "risk", T)).toBe(false);
    expect(await store.claimPush(db, ME, "2027-01-02", "risk", T)).toBe(true);
  });
});

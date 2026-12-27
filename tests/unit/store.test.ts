import { beforeEach, describe, expect, it } from "vitest";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import type { ImportRow } from "@/lib/import/parse";
import { emptyDb } from "./testDb";

let db: Db;
beforeEach(async () => {
  db = await emptyDb();
});

const ist = (s: string) => new Date(`${s}+05:30`);
const row = (day: number, title: string): ImportRow =>
  ({ day, dayLabel: `Day ${day}`, sort: 0, title, link: null, topic: null, difficulty: null, hint: null });
const T = ist("2027-01-01T19:00:00");
const log = (problemId: number, now = T, outcome: "alone" | "hint" | "stuck" = "alone") =>
  store.logAttempt(db, { problemId, outcome, confidence: 3, note: null }, now);
const seed = async () => {
  await store.applyImport(db, [row(1, "A"), row(1, "B"), row(2, "C")]);
  const p = await store.listProblems(db);
  return Object.fromEntries(p.map((x) => [x.title, x.id])) as Record<string, number>;
};

describe("attempts", () => {
  it("logs once per problem per study day", async () => {
    const id = await seed();
    expect(await log(id.A)).toBe(true);
    expect(await log(id.A, T, "stuck")).toBe(false);
    expect((await store.loadAll(db)).attempts).toHaveLength(1);
  });
  it("marks the attempt that finishes a set, and undo clears it", async () => {
    const id = await seed();
    await log(id.A);
    await log(id.B);
    const flags = async () => Object.fromEntries((await store.loadAll(db)).attempts.map((a) => [a.problemId, a.completedSet]));
    expect(await flags()).toEqual({ [id.A]: false, [id.B]: true });
    await store.undoAttempt(db, id.A, T);
    expect(await flags()).toEqual({ [id.B]: false });
  });
  it("undo leaves earlier days alone", async () => {
    const id = await seed();
    await log(id.A);
    await store.undoAttempt(db, id.A, ist("2027-01-02T19:00:00"));
    expect((await store.loadAll(db)).attempts).toHaveLength(1);
  });
  it("rejects an unknown problem", async () => {
    expect(await log(999)).toBe(false);
  });
});

describe("sessions", () => {
  it("keeps one running session across devices", async () => {
    const id = await seed();
    await store.startSession(db, id.A, T);
    await store.startSession(db, id.B, ist("2027-01-01T19:05:00"));
    const { active } = await store.loadAll(db);
    expect(active).toMatchObject({ focusProblemId: id.B, startedAt: T });
  });
  it("moves on to the next open problem after a result", async () => {
    const id = await seed();
    await store.startSession(db, id.A, T);
    const later = ist("2027-01-01T19:20:00");
    await log(id.A, later);
    expect((await store.loadAll(db)).active).toMatchObject({ focusProblemId: id.B, focusStartedAt: later });
    await log(id.B, later);
    expect((await store.loadAll(db)).active).toMatchObject({ focusProblemId: null });
  });
  it("counts whole minutes on stop", async () => {
    await store.startSession(db, null, T);
    expect(await store.stopSession(db, null, ist("2027-01-01T19:42:30"))).toEqual({ status: "stopped", minutes: 42 });
    expect((await store.loadAll(db)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 42 }]);
    expect(await store.stopSession(db, null, T)).toEqual({ status: "none" });
  });
  it("asks for real minutes after 90, and never accepts more than elapsed", async () => {
    await store.startSession(db, null, T);
    const late = ist("2027-01-01T21:00:00");
    expect(await store.stopSession(db, null, late)).toEqual({ status: "ask", elapsed: 120 });
    expect(await store.stopSession(db, 500, late)).toEqual({ status: "stopped", minutes: 120 });
  });
  it("does not reuse a timer left running since an earlier day", async () => {
    const id = await seed();
    await store.startSession(db, id.A, T);
    const nextDay = ist("2027-01-02T19:00:00");
    expect(await store.startSession(db, id.B, nextDay)).toBe(false);
    expect((await store.loadAll(db)).active).toMatchObject({ focusProblemId: id.A, startedAt: T });
    await store.stopSession(db, 40, nextDay);
    expect(await store.startSession(db, id.B, nextDay)).toBe(true);
    expect((await store.loadAll(db)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 40 }]);
  });
  it("keeps a session going past 3 am", async () => {
    const id = await seed();
    await store.startSession(db, id.A, ist("2027-01-02T02:50:00"));
    expect(await store.startSession(db, id.B, ist("2027-01-02T03:10:00"))).toBe(true);
  });
  it("credits a session that crosses 3 am to the day it began", async () => {
    await store.startSession(db, null, ist("2027-01-02T02:50:00"));
    await store.stopSession(db, null, ist("2027-01-02T03:30:00"));
    expect((await store.loadAll(db)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 40 }]);
  });
});

describe("import", () => {
  it("re-import keeps progress, archives dropped work, removes only open problems", async () => {
    const id = await seed();
    await log(id.A);
    await log(id.B);
    const rows = [row(1, "New"), row(2, "a")];
    expect(await store.previewImport(db, rows)).toMatchObject({ add: 1, update: 1, archive: 1, remove: ["C"] });
    await store.applyImport(db, rows);
    const all = await store.listProblems(db);
    expect(all.find((p) => p.id === id.A)).toMatchObject({ day: 2, title: "a" });
    expect(all.find((p) => p.id === id.B)).toMatchObject({ day: 0 });
    expect(all.some((p) => p.title === "C")).toBe(false);
    expect((await store.loadAll(db)).attempts).toHaveLength(2);
  });
  it("keeps details that the new list leaves out", async () => {
    const full = { ...row(1, "A"), link: "https://x.com/a", topic: "Arrays", difficulty: "Easy", hint: "Hash it" };
    await store.applyImport(db, [full]);
    await store.applyImport(db, [{ ...row(3, "A"), topic: "Hashing" }]);
    expect((await store.listProblems(db))[0]).toMatchObject({
      day: 3, link: "https://x.com/a", topic: "Hashing", difficulty: "Easy", hint: "Hash it",
    });
  });
  it("can add more problems after a re-import", async () => {
    await seed();
    await store.applyImport(db, [row(1, "A"), row(1, "B"), row(2, "C"), row(3, "D")]);
    expect(await store.listProblems(db)).toHaveLength(4);
  });
});

describe("plan edits", () => {
  it("refuses to delete a problem with attempts", async () => {
    const id = await seed();
    await log(id.A);
    expect(await store.deleteProblem(db, id.A)).toBe(false);
    expect(await store.deleteProblem(db, id.C)).toBe(true);
  });
  it("swaps two plan days", async () => {
    await seed();
    await store.swapDays(db, 1, 2);
    const p = await store.listProblems(db);
    expect(p.map((x) => [x.title, x.day])).toEqual([["C", 1], ["A", 2], ["B", 2]]);
  });
});

describe("push and login records", () => {
  it("claims a push once per day and kind", async () => {
    expect(await store.claimPush(db, "2027-01-01", "risk", T)).toBe(true);
    expect(await store.claimPush(db, "2027-01-01", "risk", T)).toBe(false);
    expect(await store.claimPush(db, "2027-01-02", "risk", T)).toBe(true);
  });
  it("blocks an address after 5 failures, for 15 minutes", async () => {
    for (let i = 0; i < 5; i++) await store.recordLoginFailure(db, "1.1.1.1", T);
    expect(await store.loginBlocked(db, "1.1.1.1", T)).toBe(true);
    expect(await store.loginBlocked(db, "2.2.2.2", T)).toBe(false);
    expect(await store.loginBlocked(db, "1.1.1.1", ist("2027-01-01T19:16:00"))).toBe(false);
  });
});

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as boards from "@/db/boards";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import type { ImportRow } from "@/lib/import/parse";
import { activeSheet, emptyDb, importList } from "./testDb";

const A = 1, B = 2;
const T = new Date("2027-01-01T19:00:00+05:30");
const row = (day: number, title: string): ImportRow =>
  ({ day, dayLabel: `Day ${day}`, sort: 0, title, link: `https://x.com/${title}`, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null });
let db: Db;
let a: Record<string, number>;
let before: string;
const ids = async (user: number) => Object.fromEntries((await store.listProblems(db, user)).map((p) => [p.title, p.id])) as Record<string, number>;
const snapshot = async () => JSON.stringify(await store.exportAll(db, A));
const log = (user: number, problemId: number) => store.logAttempt(db, user, { problemId, outcome: "alone", confidence: 3, note: null }, T);

/** A has a plan, a finished set, a running timer, a slot and a start date. B has nothing. */
beforeEach(async () => {
  db = await emptyDb();
  await importList(db, A, [row(1, "X"), row(1, "Y"), row(2, "Z")]);
  a = await ids(A);
  await log(A, a.X);
  await log(A, a.Y);
  await store.startSession(db, A, a.Z, T);
  await store.setSlot(db, A, "2027-01-01", "night");
  await store.setStartDate(db, A, "2027-01-01");
  before = await snapshot();
});

describe("a second person", () => {
  it("sees none of the first person's data", async () => {
    expect(await store.loadAll(db, B)).toMatchObject({ sheets: [], items: [], placements: [], problems: [], attempts: [], sessions: [], active: null });
    expect(await store.exportAll(db, B)).toEqual({ settings: [], sheets: [], sheetItems: [], problems: [], attempts: [], sessions: [], dailyChoices: [] });
    expect(await store.getSlot(db, B, "2027-01-01")).toBeNull();
  });
  it("cannot log, undo, edit or delete the first person's problems", async () => {
    expect(await log(B, a.Z)).toBe(false);
    await store.undoAttempt(db, B, a.X, T);
    await store.saveProblem(db, B, (await activeSheet(db, A))!, a.Z, { title: "Hacked", day: 9, link: null, topic: null, difficulty: null, hint: null, doneBefore: false });
    expect(await store.deleteProblem(db, B, await activeSheet(db, B), a.Z)).toBe("kept");
    await store.startSession(db, B, a.Z, T);
    expect((await store.loadAll(db, B)).active?.focusProblemId ?? null).toBeNull();
    expect(await snapshot()).toBe(before);
  });
  it("cannot read or write the first person's board or images", async () => {
    const PNG = { mimeType: "image/png", bytes: new Uint8Array([1, 2]) };
    await boards.saveImage(db, A, a.Z, "f1", PNG);
    await boards.saveBoard(db, A, a.Z, { base: null, version: crypto.randomUUID(), elements: [{ id: "p", type: "image", fileId: "f1" }], background: null });
    const mine = await boards.loadBoard(db, A, a.Z);

    expect(await boards.loadBoard(db, B, a.Z)).toBeNull();
    expect(await boards.findItem(db, B, a.Z)).toBeNull();
    expect(await boards.saveBoard(db, B, a.Z, { base: mine!.version, version: crypto.randomUUID(), elements: [], background: null })).toEqual({ status: "gone" });
    expect(await boards.loadImage(db, B, a.Z, "f1")).toBeNull();
    expect(await boards.saveImage(db, B, a.Z, "f9", PNG)).toBe("gone");
    expect(await boards.boardIds(db, B)).toEqual([]);
    // Y has no board, so only the link between item and owner can refuse these.
    await expect(db.execute(sql`insert into boards values (${B}, ${a.Y}, 'v', '[]', null, now())`)).rejects.toThrow();
    await expect(db.execute(sql`insert into board_images values (${B}, ${a.Y}, 'f', 'image/png', '', now())`)).rejects.toThrow();
    expect(await boards.loadBoard(db, A, a.Z)).toEqual(mine);
    expect(await boards.loadImage(db, A, a.Z, "f1")).not.toBeNull();
  });
  it("can use the same titles and links without touching the first person's rows", async () => {
    await importList(db, B, [row(1, "X"), row(1, "Y")]);
    await importList(db, B, [row(1, "Y"), row(2, "X"), row(3, "W")]);
    await store.swapDays(db, B, (await activeSheet(db, B))!, 1, 2);
    const b = await ids(B);
    expect(Object.values(b).some((id) => Object.values(a).includes(id))).toBe(false);
    await log(B, b.X);
    await store.undoAttempt(db, B, b.X, T);
    await store.stopSession(db, B, 5, T);
    await store.setSlot(db, B, "2027-01-01", "evening");
    await store.setStartDate(db, B, "2027-02-02");
    expect(await snapshot()).toBe(before);
  });
  it("runs a separate timer", async () => {
    expect(await store.startSession(db, B, null, T)).toBe(true);
    await store.stopSession(db, B, null, new Date(T.getTime() + 600_000));
    expect((await store.loadAll(db, B)).sessions).toEqual([{ studyDate: "2027-01-01", minutes: 10 }]);
    expect((await store.loadAll(db, A)).active).not.toBeNull();
  });
  it("takes over a shared browser's reminders, but cannot remove the first person's", async () => {
    const sub = { endpoint: "https://push/shared", p256dh: "k", auth: "a" };
    await store.saveSubscription(db, A, sub);
    await store.deleteSubscription(db, B, sub.endpoint);
    expect(await store.listSubscriptions(db, A)).toHaveLength(1);
    await store.saveSubscription(db, B, sub);
    expect(await store.listSubscriptions(db, A)).toHaveLength(0);
    expect(await store.listSubscriptions(db, B)).toHaveLength(1);
  });
  it("gets reminders independently", async () => {
    expect(await store.claimPush(db, A, "2027-01-01", "risk", T)).toBe(true);
    expect(await store.claimPush(db, B, "2027-01-01", "risk", T)).toBe(true);
    expect(await store.claimPush(db, B, "2027-01-01", "risk", T)).toBe(false);
  });
});

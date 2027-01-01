import { beforeEach, describe, expect, it } from "vitest";
import { loadBoard, saveBoard } from "@/db/boards";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import type { ImportRow } from "@/lib/import/parse";
import { buildOverview } from "@/lib/overview";
import { phoneStatus } from "@/lib/phoneStatus";
import { unplaced } from "@/lib/sheets";
import { emptyDb } from "./testDb";

const ME = 1, OTHER = 2;
const T = new Date("2027-01-01T19:00:00+05:30");
const later = (days: number) => new Date(T.getTime() + days * 86_400_000);
const row = (day: number, title: string, more: Partial<ImportRow> = {}): ImportRow =>
  ({ day, dayLabel: `Day ${day}`, sort: 0, title, link: `https://x.com/${title}`, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null, ...more });

// Y and W share a day in B, but not in A.
const LIST_A = [row(1, "X"), row(1, "Y"), row(2, "W")];
const LIST_B = [row(1, "P"), row(2, "Y"), row(2, "W"), row(3, "Q")];
let db: Db;
let a: number, b: number;
let id: Record<string, number>;

const log = (title: string, now = T, outcome: "alone" | "stuck" = "alone") => store.logAttempt(db, ME, { problemId: id[title], outcome, confidence: 3, note: null }, now);
const titles = async (sheet: number) => (await store.listProblems(db, ME, sheet)).map((p) => `${p.day} ${p.title}`);
const library = async () => (await store.listItems(db, ME)).map((p) => p.title).sort();
const sets = async () => Object.fromEntries((await store.loadAll(db, ME)).attempts.map((x) => [Object.keys(id).find((t) => id[t] === x.problemId), x.completedSet]));
const overview = async (now = "2027-01-01") => buildOverview(await store.loadAll(db, ME), now);
const phone = async (now = T) => phoneStatus(await store.loadAll(db, ME), now);

beforeEach(async () => {
  db = await emptyDb();
  a = (await store.applyImport(db, ME, LIST_A, { name: "A", activate: false }))!;
  b = (await store.applyImport(db, ME, LIST_B, { name: "B", activate: false }))!;
  id = Object.fromEntries((await store.listItems(db, ME)).map((p) => [p.title, p.id]));
});

describe("adding a sheet", () => {
  it("makes the first one active, and a later one only when asked", async () => {
    expect(await store.listSheets(db, ME)).toEqual([{ id: a, name: "A", active: true }, { id: b, name: "B", active: false }]);
    const c = await store.applyImport(db, ME, [row(1, "R")], { name: "C", activate: true });
    expect((await store.listSheets(db, ME)).filter((s) => s.active).map((s) => s.id)).toEqual([c]);
  });
  it("keeps one copy of an item that both hold, each in its own place", async () => {
    expect(await library()).toEqual(["P", "Q", "W", "X", "Y"]);
    expect(await titles(a)).toEqual(["1 X", "1 Y", "2 W"]);
    expect(await titles(b)).toEqual(["1 P", "2 Y", "2 W", "3 Q"]);
  });
  it("says what is new and what is already known", async () => {
    expect(await store.previewImport(db, ME, [row(1, "X"), row(1, "New")], { name: "C", activate: true })).toEqual({ add: 1, update: 0, shared: 1, archive: 0, leave: 0, remove: [] });
  });
  it("adds no items when the same list is imported twice as new sheets", async () => {
    await store.applyImport(db, ME, LIST_B, { name: "B again", activate: false });
    expect(await library()).toHaveLength(5);
  });
});

describe("updating a sheet", () => {
  it("leaves the other sheet alone, and removes only what no sheet holds", async () => {
    await log("X");
    const rows = [row(4, "W")];
    expect(await store.previewImport(db, ME, rows, { sheet: a })).toEqual({ add: 0, update: 1, shared: 0, archive: 1, leave: 1, remove: [] });
    await store.applyImport(db, ME, rows, { sheet: a });
    expect(await titles(a)).toEqual(["4 W"]);
    expect(await titles(b)).toEqual(["1 P", "2 Y", "2 W", "3 Q"]);
    await store.applyImport(db, ME, [row(1, "Y")], { sheet: b });
    expect(await library()).toEqual(["W", "X", "Y"]);
  });
  it("shows a dropped item with results as earlier work, and takes it back later", async () => {
    await log("X");
    await store.applyImport(db, ME, [row(1, "Y")], { sheet: a });
    expect(unplaced(await store.loadAll(db, ME)).map((p) => p.title)).toEqual(["X"]);
    await store.applyImport(db, ME, [row(1, "X")], { name: "C", activate: false });
    const data = await store.loadAll(db, ME);
    expect(unplaced(data)).toEqual([]);
    expect(data.attempts).toHaveLength(1);
  });
  it("can tick off a shared item, but not untick what the other sheet knows", async () => {
    await store.applyImport(db, ME, [row(1, "X", { doneBefore: true }), row(1, "Y", { doneBefore: true })], { sheet: a });
    await store.applyImport(db, ME, [row(1, "X", { doneBefore: false }), row(1, "Y", { doneBefore: false })], { sheet: a });
    const done = (await store.listItems(db, ME)).filter((p) => p.doneBefore).map((p) => p.title);
    expect(done).toEqual(["Y"]);
  });
  it("keeps a sprint that the new list leaves out", async () => {
    await store.applyImport(db, ME, [row(1, "X", { sprint: 3 })], { sheet: a });
    await store.applyImport(db, ME, [row(2, "X")], { sheet: a });
    expect(await store.listProblems(db, ME, a)).toMatchObject([{ day: 2, sprint: 3 }]);
  });
});

describe("switching", () => {
  it("moves today and the phone to the other sheet", async () => {
    expect((await phone()).problems.map((p) => p.title)).toEqual(["X", "Y"]);
    expect(await store.switchSheet(db, ME, b)).toBe(true);
    expect(await phone()).toMatchObject({ state: "pending", blocked: true, problems: [{ title: "P" }] });
  });
  it("counts an item finished in one sheet as done in the other", async () => {
    await log("Y");
    await log("P", later(1));
    await store.switchSheet(db, ME, b);
    const o = await overview("2027-01-05");
    expect(o.plan).toMatchObject({ state: "active", day: 2 });
    expect(o.plan.problems.map((p) => p.title)).toEqual(["W"]);
    expect(o.sheets).toMatchObject([{ id: a, done: 1, total: 3 }, { id: b, active: true, done: 2, total: 4 }]);
    expect([o.done.size, o.subjects[0].total]).toEqual([2, 5]);
  });
  it("keeps a finished day finished, and shows the new sheet's day as open", async () => {
    await log("X");
    await log("Y");
    await store.switchSheet(db, ME, b);
    expect(await phone()).toMatchObject({ state: "done", blocked: false });
    expect((await overview()).plan).toMatchObject({ state: "active", day: 1 });
    expect(await phone(later(1))).toMatchObject({ state: "pending", problems: [{ title: "P" }] });
  });
  it("keeps the timer, but lets go of the item", async () => {
    await store.startSession(db, ME, id.X, T);
    await store.switchSheet(db, ME, b);
    expect((await store.loadAll(db, ME)).active).toMatchObject({ startedAt: T, focusProblemId: null, focusStartedAt: null });
  });
  it("does nothing when the sheet is already active", async () => {
    await store.startSession(db, ME, id.X, T);
    expect(await store.switchSheet(db, ME, a)).toBe(true);
    expect((await store.loadAll(db, ME)).active).toMatchObject({ focusProblemId: id.X });
  });
  it("lets a review from the other sheet be logged, without finishing a set", async () => {
    await log("X", T, "stuck");
    await store.switchSheet(db, ME, b);
    expect((await overview("2027-01-04")).review).toMatchObject({ title: "X" });
    expect(await log("X", later(3))).toBe(true);
    expect((await store.loadAll(db, ME)).attempts.map((x) => x.completedSet)).toEqual([false, false]);
    expect(await phone(later(3))).toMatchObject({ state: "pending" });
  });
  it("leaves nothing to do when everything in the new sheet is already done", async () => {
    const c = (await store.applyImport(db, ME, [row(1, "X")], { name: "C", activate: false }))!;
    await log("X");
    await store.switchSheet(db, ME, c);
    expect(await phone(later(1))).toMatchObject({ state: "allDone", blocked: false });
  });
});

describe("undoing a result", () => {
  it("reopens the day it belonged to, even after a switch", async () => {
    await log("X");
    await log("Y");
    await store.switchSheet(db, ME, b);
    await store.undoAttempt(db, ME, id.X, T);
    expect(await sets()).toEqual({ Y: false });
    expect(await phone()).toMatchObject({ state: "pending" });
  });
  it("leaves a finished day alone when only the other sheet puts the two items together", async () => {
    await log("X");
    await log("Y");
    await log("W");
    await store.undoAttempt(db, ME, id.W, T);
    expect(await sets()).toEqual({ X: false, Y: true });
    expect(await phone()).toMatchObject({ state: "done" });
  });
  it("uses the active sheet for results from before there were sheets", async () => {
    await log("X");
    await log("Y");
    await db.execute("update attempts set completed_sheet_id = null");
    await store.undoAttempt(db, ME, id.X, T);
    expect(await sets()).toEqual({ Y: false });
  });
});

describe("editing one sheet", () => {
  const edit = { title: "Y2", day: 5, link: null, topic: null, difficulty: null, hint: null, doneBefore: false };
  it("moves an item in that sheet only, and renames it everywhere", async () => {
    expect(await store.saveProblem(db, ME, a, id.Y, edit)).toBe(true);
    expect(await titles(a)).toEqual(["1 X", "2 W", "5 Y2"]);
    expect(await titles(b)).toEqual(["1 P", "2 Y2", "2 W", "3 Q"]);
  });
  it("gives earlier work a place again", async () => {
    await log("X");
    await store.applyImport(db, ME, [row(1, "Y")], { sheet: a });
    await store.saveProblem(db, ME, a, id.X, { ...edit, title: "X", day: 2 });
    expect(await titles(a)).toEqual(["1 Y", "2 X"]);
  });
  it("swaps days in that sheet only", async () => {
    await store.swapDays(db, ME, b, 2, 3);
    expect(await titles(b)).toEqual(["1 P", "2 Q", "3 Y", "3 W"]);
    expect(await titles(a)).toEqual(["1 X", "1 Y", "2 W"]);
  });
  it("deletes from that sheet, and from the library only when no sheet is left", async () => {
    expect(await store.deleteProblem(db, ME, a, id.Y)).toBe("deleted");
    expect(await titles(a)).toEqual(["1 X", "2 W"]);
    expect(await library()).toContain("Y");
    expect(await store.deleteProblem(db, ME, b, id.Y)).toBe("deleted");
    expect(await library()).not.toContain("Y");
  });
  it("keeps an item that is marked done before as earlier work", async () => {
    await store.saveProblem(db, ME, a, id.X, { ...edit, title: "X", doneBefore: true });
    expect(await store.deleteProblem(db, ME, a, id.X)).toBe("deleted");
    expect(unplaced(await store.loadAll(db, ME)).map((p) => p.title)).toEqual(["X"]);
  });
  it("can delete earlier work once its result is undone", async () => {
    await log("X");
    await store.applyImport(db, ME, [row(1, "Y")], { sheet: a });
    expect(await store.deleteProblem(db, ME, null, id.X)).toBe("kept");
    await store.undoAttempt(db, ME, id.X, T);
    expect(await store.deleteProblem(db, ME, null, id.X)).toBe("deleted");
    expect(await store.deleteProblem(db, ME, null, id.Y)).toBe("kept");
  });
});

describe("renaming and deleting a sheet", () => {
  it("renames", async () => {
    expect(await store.renameSheet(db, ME, b, "New year")).toBe(true);
    expect((await store.listSheets(db, ME)).map((s) => s.name)).toEqual(["A", "New year"]);
  });
  it("keeps what another sheet holds or has results, and removes the rest", async () => {
    await log("P");
    expect(await store.deleteSheet(db, ME, b)).toBe(true);
    expect(await library()).toEqual(["P", "W", "X", "Y"]);
    expect(unplaced(await store.loadAll(db, ME)).map((p) => p.title)).toEqual(["P"]);
  });
  it("refuses the active sheet, unless it is the only one", async () => {
    expect(await store.deleteSheet(db, ME, a)).toBe(false);
    await store.deleteSheet(db, ME, b);
    expect(await store.deleteSheet(db, ME, a)).toBe(true);
    expect(await phone()).toMatchObject({ state: "empty", blocked: false });
  });
});

// P and Q are only in B, and have no results.
describe("an item with a board", () => {
  const draw = async (title: string, elements = [{ id: "s", type: "freedraw" }]) =>
    saveBoard(db, ME, id[title], { base: (await loadBoard(db, ME, id[title]))!.version, version: crypto.randomUUID(), elements, background: null });

  it("is kept by an import, which still removes one without", async () => {
    await draw("P");
    const list = [row(2, "Y"), row(2, "W")];
    expect(await store.previewImport(db, ME, list, { sheet: b })).toMatchObject({ archive: 1, remove: ["Q"] });
    await store.applyImport(db, ME, list, { sheet: b });
    expect(unplaced(await store.loadAll(db, ME)).map((p) => p.title)).toEqual(["P"]);
    expect((await loadBoard(db, ME, id.P))!.elements).toHaveLength(1);
    expect((await overview()).done.has(id.P)).toBe(false);
  });
  it("is kept when its sheet is deleted", async () => {
    await draw("P");
    expect(await store.deleteSheet(db, ME, b)).toBe(true);
    expect(await library()).toEqual(["P", "W", "X", "Y"]);
  });
  it("can be deleted by hand only after the board is cleared", async () => {
    await draw("P");
    expect(await store.deleteProblem(db, ME, b, id.P)).toBe("board");
    expect(await titles(b)).toContain("1 P");
    await draw("P", []);
    expect(await store.deleteProblem(db, ME, b, id.P)).toBe("deleted");
  });
  it("changes nothing but the list of boards", async () => {
    await log("X");
    const before = [await overview(), await phone()];
    await draw("Y");
    expect([await overview(), await phone()]).toEqual(before);
    expect((await store.loadAll(db, ME)).boards).toEqual([id.Y]);
  });
});

describe("another person's sheet", () => {
  it("is refused everywhere", async () => {
    const before = JSON.stringify(await store.exportAll(db, ME));
    const edit = { title: "Hacked", day: 1, link: null, topic: null, difficulty: null, hint: null, doneBefore: false };
    expect(await store.previewImport(db, OTHER, [row(1, "X")], { sheet: a })).toBeNull();
    expect(await store.applyImport(db, OTHER, [row(1, "X")], { sheet: a })).toBeNull();
    expect(await store.listProblems(db, OTHER, a)).toEqual([]);
    expect(await store.switchSheet(db, OTHER, a)).toBe(false);
    expect(await store.renameSheet(db, OTHER, a, "Mine")).toBe(false);
    expect(await store.deleteSheet(db, OTHER, a)).toBe(false);
    expect(await store.saveProblem(db, OTHER, a, null, edit)).toBe(false);
    expect(await store.saveProblem(db, OTHER, a, id.X, edit)).toBe(false);
    expect(await store.deleteProblem(db, OTHER, a, id.W)).toBe("kept");
    await store.swapDays(db, OTHER, a, 1, 2);
    expect(JSON.stringify(await store.exportAll(db, ME))).toBe(before);
    expect(await store.listItems(db, OTHER)).toEqual([]);
  });
  it("cannot be filled with the first person's items", async () => {
    const mine = (await store.applyImport(db, OTHER, [row(1, "Z")], { name: "Mine", activate: true }))!;
    const edit = { title: "Hacked", day: 1, link: null, topic: null, difficulty: null, hint: null, doneBefore: false };
    expect(await store.saveProblem(db, OTHER, mine, id.X, edit)).toBe(false);
    expect((await store.listProblems(db, OTHER, mine)).map((p) => p.title)).toEqual(["Z"]);
  });
});

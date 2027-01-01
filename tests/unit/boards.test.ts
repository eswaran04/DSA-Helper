import { beforeEach, describe, expect, it } from "vitest";
import * as boards from "@/db/boards";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import type { ImportRow } from "@/lib/import/parse";
import type { BoardElement } from "@/lib/board/scene";
import { emptyDb, importList } from "./testDb";

const ME = 1;
const T = new Date("2027-01-01T19:00:00+05:30");
const row = (title: string): ImportRow =>
  ({ day: 1, dayLabel: "Day 1", sort: 0, title, link: null, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null });
const stroke = (id: string): BoardElement => ({ id, type: "freedraw" });
const picture = (id: string, fileId: string): BoardElement => ({ id, type: "image", fileId });
const PNG = { mimeType: "image/png", bytes: new Uint8Array([137, 80, 0, 255]) };

let db: Db;
let id: Record<string, number>;
const save = (base: string | null, elements: BoardElement[], problem = id.X) =>
  boards.saveBoard(db, ME, problem, { base, version: crypto.randomUUID(), elements, background: null }, T);
const load = (problem = id.X) => boards.loadBoard(db, ME, problem);
const version = async (answer: Promise<boards.Saved>) => {
  const r = await answer;
  if (r.status !== "saved") throw new Error(`not saved: ${r.status}`);
  return r.version;
};

beforeEach(async () => {
  db = await emptyDb();
  await importList(db, ME, [row("X"), row("Y")]);
  id = Object.fromEntries((await store.listItems(db, ME)).map((p) => [p.title, p.id]));
});

describe("a board", () => {
  it("is empty until something is drawn, and then loads again", async () => {
    expect(await load()).toEqual({ version: null, elements: [], background: null });
    expect(await boards.boardIds(db, ME)).toEqual([]);
    const r = await save(null, [stroke("a")]);
    expect(r).toEqual({ status: "saved", version: expect.any(String) });
    expect(await load()).toMatchObject({ elements: [stroke("a")] });
    expect(await boards.boardIds(db, ME)).toEqual([id.X]);
  });
  it("stores the version the browser made", async () => {
    const v = crypto.randomUUID();
    expect(await boards.saveBoard(db, ME, id.X, { base: null, version: v, elements: [stroke("a")], background: "#fff" })).toEqual({ status: "saved", version: v });
    expect(await load()).toEqual({ version: v, elements: [stroke("a")], background: "#fff" });
  });
  it("refuses a save made from an outdated version", async () => {
    const first = await version(save(null, [stroke("a")]));
    const second = await version(save(first, [stroke("b")]));
    expect(await save(first, [stroke("c")])).toEqual({ status: "conflict", version: second });
    expect(await save(null, [stroke("c")])).toEqual({ status: "conflict", version: second });
    expect((await load())!.elements).toEqual([stroke("b")]);
  });
  it("refuses an old tab after the board was cleared and drawn anew", async () => {
    const first = await version(save(null, [stroke("a")]));
    expect(await save(first, [])).toEqual({ status: "saved", version: null });
    const anew = await version(save(null, [stroke("b")]));
    expect(anew).not.toBe(first);
    expect(await save(first, [stroke("c")])).toEqual({ status: "conflict", version: anew });
  });
  it("stores nothing for an item that does not exist", async () => {
    expect(await load(999)).toBeNull();
    expect(await save(null, [stroke("a")], 999)).toEqual({ status: "gone" });
    expect(await boards.findItem(db, ME, 999)).toBeNull();
    expect(await boards.findItem(db, ME, id.X)).toEqual({ id: id.X, title: "X", link: null });
  });
  it("keeps text that Postgres cannot hold as a plain value", async () => {
    const text = { id: "t", type: "text", text: "a\u0000b \ud83d" };
    expect(await save(null, [text])).toMatchObject({ status: "saved" });
    expect((await load())!.elements).toEqual([text]);
  });
});

describe("images on a board", () => {
  it("are named when missing, and nothing is saved until they are stored", async () => {
    expect(await save(null, [picture("p", "f1"), picture("q", "f1")])).toEqual({ status: "missing", files: ["f1"] });
    expect((await load())!.version).toBeNull();
    expect(await boards.saveImage(db, ME, id.X, "f1", PNG)).toBe("stored");
    expect(await boards.saveImage(db, ME, id.X, "f1", PNG)).toBe("stored");
    expect(await save(null, [picture("p", "f1")])).toMatchObject({ status: "saved" });
    const stored = (await boards.loadImage(db, ME, id.X, "f1"))!;
    expect([stored.mimeType, ...stored.bytes]).toEqual(["image/png", 137, 80, 0, 255]);
  });
  it("are deleted once the board no longer uses them, and all of them once it is empty", async () => {
    await boards.saveImage(db, ME, id.X, "f1", PNG);
    await boards.saveImage(db, ME, id.X, "f2", PNG);
    const v = await version(save(null, [picture("p", "f1")]));
    expect(await boards.loadImage(db, ME, id.X, "f2")).toBeNull();
    await save(v, []);
    expect(await boards.loadImage(db, ME, id.X, "f1")).toBeNull();
    expect(await boards.boardIds(db, ME)).toEqual([]);
  });
  it("belong to one board", async () => {
    await boards.saveImage(db, ME, id.X, "f1", PNG);
    expect(await save(null, [picture("p", "f1")], id.Y)).toEqual({ status: "missing", files: ["f1"] });
    await boards.saveImage(db, ME, id.Y, "f1", PNG);
    await version(save(null, [stroke("a")], id.Y));
    expect(await boards.loadImage(db, ME, id.X, "f1")).not.toBeNull();
  });
  it("are refused once the database is nearly full, except those it already has", async () => {
    await boards.saveImage(db, ME, id.X, "f1", PNG);
    expect(await boards.saveImage(db, ME, id.X, "f2", PNG, T, 0)).toBe("full");
    expect(await boards.saveImage(db, ME, id.X, "f1", PNG, T, 0)).toBe("stored");
  });
  it("do not keep an item from being deleted when they never reached a board", async () => {
    await boards.saveImage(db, ME, id.X, "f1", PNG);
    await importList(db, ME, [row("Y")]);
    expect((await store.listItems(db, ME)).map((p) => p.title)).toEqual(["Y"]);
  });
});

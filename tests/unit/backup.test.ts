import { beforeEach, describe, expect, it } from "vitest";
import { saveBoard, saveImage } from "@/db/boards";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import { backupParts } from "@/lib/backup";
import type { ImportRow } from "@/lib/import/parse";
import { emptyDb, importList } from "./testDb";

const ME = 1, OTHER = 2;
const row = (title: string): ImportRow =>
  ({ day: 1, dayLabel: "Day 1", sort: 0, title, link: null, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null });
const picture = { id: "p", type: "image", fileId: "f1" };
let db: Db;
let x: number, y: number;
const pieces = async (user: number) => {
  const all: string[] = [];
  for await (const piece of backupParts(db, user)) all.push(piece);
  return all;
};
const backup = async (user: number) => JSON.parse((await pieces(user)).join(""));

beforeEach(async () => {
  db = await emptyDb();
  await importList(db, ME, [row("X"), row("Y")]);
  [x, y] = (await store.listItems(db, ME)).map((p) => p.id);
  await saveImage(db, ME, x, "f1", { mimeType: "image/png", bytes: new Uint8Array([137, 80, 0, 255]) });
  await saveBoard(db, ME, x, { base: null, version: crypto.randomUUID(), elements: [picture], background: "#fff" });
  await saveBoard(db, ME, y, { base: null, version: crypto.randomUUID(), elements: [{ id: "s", type: "freedraw" }], background: null });
});

describe("the backup", () => {
  it("adds boards and images to everything that was there", async () => {
    const r = await backup(ME);
    expect(r).toMatchObject(JSON.parse(JSON.stringify(await store.exportAll(db, ME))));
    expect(r.boards).toEqual([
      { problemId: x, version: expect.any(String), elements: [picture], background: "#fff" },
      { problemId: y, version: expect.any(String), elements: [{ id: "s", type: "freedraw" }], background: null },
    ]);
    expect(r.boardImages).toEqual([{ problemId: x, fileId: "f1", mimeType: "image/png", base64: "iVAA/w==" }]);
  });
  it("is valid without any boards, and holds nothing of another person's", async () => {
    expect(await backup(OTHER)).toEqual({ settings: [], sheets: [], sheetItems: [], problems: [], attempts: [], sessions: [], dailyChoices: [], boards: [], boardImages: [] });
  });
  it("sends each board and image as its own piece", async () => {
    const all = await pieces(ME);
    expect(all.filter((p) => p.includes('"elements"'))).toHaveLength(2);
    expect(all.filter((p) => p.includes('"base64"'))).toHaveLength(1);
  });
});

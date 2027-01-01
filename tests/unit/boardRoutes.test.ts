import { beforeEach, describe, expect, it, vi } from "vitest";
import * as accounts from "@/db/accounts";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import { emptyDb, importList } from "./testDb";

let db: Db;
let token: string | undefined;
let full = false;
let broken = false;
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (token ? { value: token } : undefined) }) }));
vi.mock("@/db", () => ({ getDb: async () => db }));
// A test database never gets near the limit.
vi.mock("@/db/boards", async (original) => {
  const real = await original<typeof import("@/db/boards")>();
  return {
    ...real,
    saveImage: (...args: Parameters<typeof real.saveImage>) => (full ? Promise.resolve("full") : real.saveImage(...args)),
    loadImage: (...args: Parameters<typeof real.loadImage>) => (broken ? Promise.reject(new Error("connection lost")) : real.loadImage(...args)),
  };
});
const board = await import("@/app/api/board/[problem]/route");
const image = await import("@/app/api/board/[problem]/images/[file]/route");
const backup = await import("@/app/api/export/route");

const ME = 2, OTHER = 1;
const row = { day: 1, dayLabel: "Day 1", sort: 0, title: "X", link: null, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null };
const PNG = new Uint8Array([137, 80, 0, 255]);
const stroke = { id: "a", type: "freedraw" };
let item: string, theirs: string;

const url = "http://localhost/api/board/x";
const at = (problem: string) => ({ params: Promise.resolve({ problem }) });
const fileAt = (problem: string, file: string) => ({ params: Promise.resolve({ problem, file }) });
const getBoard = (problem = item, have?: string) => board.GET(new Request(have ? `${url}?have=${have}` : url), at(problem));
const putRaw = (body: string, problem = item) => board.PUT(new Request(url, { method: "PUT", body }), at(problem));
const putBoard = (base: string | null, elements: unknown[], problem = item, version: string = crypto.randomUUID()) =>
  putRaw(JSON.stringify({ base, version, elements, background: null }), problem);
const getImage = (problem = item, file = "f1") => image.GET(new Request(url), fileAt(problem, file));
const putImage = (bytes: Uint8Array = PNG, type = "image/png", problem = item, file = "f1") =>
  image.PUT(new Request(url, { method: "PUT", headers: { "content-type": type }, body: bytes as BodyInit }), fileAt(problem, file));
const all = (problem = item) => Promise.all([getBoard(problem), putBoard(null, [stroke], problem), getImage(problem), putImage(PNG, "image/png", problem)]);

beforeEach(async () => {
  db = await emptyDb();
  full = broken = false;
  await importList(db, ME, [row]);
  await importList(db, OTHER, [row]);
  item = String((await store.listItems(db, ME))[0].id);
  theirs = String((await store.listItems(db, OTHER))[0].id);
  token = await accounts.createLogin(db, ME);
});

describe("board routes", () => {
  it("all four refuse someone who is not logged in", async () => {
    token = undefined;
    expect((await all()).map((r) => r.status)).toEqual([401, 401, 401, 401]);
  });
  it("all four answer 404 for another person's item and for a bad ID", async () => {
    for (const bad of [theirs, "999", "0", "-1", "abc", "1e3", "99999999999"]) {
      expect((await all(bad)).map((r) => r.status), bad).toEqual([404, 404, 404, 404]);
    }
  });
  it("saves, loads, and answers 204 when nothing is newer", async () => {
    expect(await (await getBoard()).json()).toEqual({ version: null, elements: [], background: null });
    const version = crypto.randomUUID();
    const saved = await putBoard(null, [stroke], item, version);
    expect([saved.status, await saved.json()]).toEqual([200, { version }]);
    const loaded = await getBoard();
    expect(loaded.headers.get("cache-control")).toBe("no-store");
    expect(await loaded.json()).toEqual({ version, elements: [stroke], background: null });
    expect((await getBoard(item, version)).status).toBe(204);
    expect((await getBoard(item, crypto.randomUUID())).status).toBe(200);
    expect(await (await putBoard(version, [])).json()).toEqual({ version: null });
  });
  it("answers 409 with the current version, and 422 with the missing images", async () => {
    const { version } = await (await putBoard(null, [stroke])).json();
    const late = await putBoard(null, [stroke]);
    expect([late.status, await late.json()]).toEqual([409, { version }]);
    const missing = await putBoard(version, [{ id: "p", type: "image", fileId: "f1" }]);
    expect([missing.status, await missing.json()]).toEqual([422, { missing: ["f1"] }]);
    expect((await putImage()).status).toBe(204);
    expect((await putBoard(version, [{ id: "p", type: "image", fileId: "f1" }])).status).toBe(200);
  });
  it("keeps an element's other fields", async () => {
    const line = { id: "a", type: "freedraw", points: [[0, 0], [5, 5]], customData: { n: null } };
    await putBoard(null, [line]);
    expect((await (await getBoard()).json()).elements).toEqual([line]);
  });
  it("refuses a drawing that is too big or malformed", async () => {
    expect((await putRaw("x".repeat(4_000_001))).status).toBe(413);
    for (const body of ["{}", "not json", "null", JSON.stringify({ base: null, version: "v1", elements: [], background: null })]) {
      expect((await putRaw(body)).status, body).toBe(400);
    }
    for (const bad of [{ type: "freedraw" }, { id: "", type: "freedraw" }, { id: "a" }, { id: "p", type: "image", fileId: "../x" }, "a"]) {
      expect((await putBoard(null, [bad])).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await (await getBoard()).json()).version).toBeNull();
  });
  it("takes a drawing of nearly 4 MB", async () => {
    const big = { id: "t", type: "text", text: "x".repeat(3_900_000) };
    expect((await putBoard(null, [big])).status).toBe(200);
  });
});

describe("image routes", () => {
  it("send an image so that it cannot run code as this site", async () => {
    await putImage();
    const r = await getImage();
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
    expect(Object.fromEntries(r.headers)).toMatchObject({
      "content-type": "image/png",
      "content-disposition": "attachment",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, max-age=31536000, immutable",
      vary: "Cookie",
    });
    expect((await getImage(item, "f2")).status).toBe(404);
  });
  it("refuse an image of the wrong type, size or name", async () => {
    expect((await putImage(PNG, "text/html")).status).toBe(415);
    expect((await putImage(new Uint8Array(4 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await putImage(new Uint8Array(4 * 1024 * 1024))).status).toBe(204);
    expect((await putImage(new Uint8Array(0), "image/png", item, "f3")).status).toBe(400);
    expect((await putImage(PNG, "image/png", item, "a b")).status).toBe(400);
  });
  it("say when there is no room left", async () => {
    full = true;
    expect((await putImage()).status).toBe(507);
  });
});

describe("the backup download", () => {
  it("holds the boards, and breaks off when it cannot be finished", async () => {
    await putImage();
    await putBoard(null, [stroke, { id: "p", type: "image", fileId: "f1" }]);
    const r = await backup.GET();
    expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="dsa-tracker-/);
    expect(await r.json()).toMatchObject({ problems: [{ title: "X" }], boards: [{ elements: [stroke, { id: "p" }] }], boardImages: [{ fileId: "f1" }] });
    broken = true;
    await expect((await backup.GET()).text()).rejects.toThrow("connection lost");
  });
});

# Whiteboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every problem and lesson an endless whiteboard with pasted images that saves as you draw.

**Architecture:** Two new tables hold one drawing per item and its images. Four route handlers load and save them, and refuse a save made from an outdated version. In the browser, a plain TypeScript saver decides when to save, retry, upload and ask, and a thin React screen connects it to Excalidraw.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, Drizzle on Postgres (PGlite locally), zod 4, `@excalidraw/excalidraw` 0.18.1, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2027-01-01-whiteboard-design.md`

## Global Constraints

- Work on a new branch `whiteboard`, started from `multi-sheet`. Do not push, deploy or touch the live site or its database.
- Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. This version differs from older ones.
- Every function that reads or writes a person's data takes their user ID first and filters by it. The ID comes only from the login, never from the browser.
- Migrations `0001` and `0003` are edited by hand. Do not regenerate them. `0004` only adds tables.
- Boards never affect XP, streak, freezes, badges, reviews, whether a day is done, or the shape of `GET /api/status`.
- `loadAll()` returns only the IDs of items with a board, never a drawing.
- Exact values: wait 1 s, longest wait 10 s, first retry 2 s, longest retry gap 30 s, drawing 4,000,000 bytes, image 4 × 1024 × 1024 bytes, no new images above a database of 800,000,000 bytes.
- Code comments and on-screen text follow the repo: short, plain sentences.
- End every commit message with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. Opening a board and leaving without drawing: nothing is stored, so the item is not kept forever. (Tasks 1 and 7)
2. A save arrives but its answer is lost, common when an iPhone suspends the page: the next try continues, and no "changed on another device" question appears. (Tasks 6 and 7)
3. A board that fails to load: an error with "Try again", never an empty canvas that looks like lost notes. (Task 7)
4. Pasted text with characters Postgres refuses in `jsonb`, such as a null character or half an emoji: it saves. (Task 2)
5. Leaving the board right after a stroke, or while it says "Not saved", and opening it again: the stroke is there and gets saved. (Task 7)

---

### Task 1: Excalidraw runs here

Decides whether the plan goes ahead. **If Step 6 cannot be made to pass, stop and report. Do not start Task 2 or pick another library.**

**Files:**
- Create: `src/lib/board/scene.ts`, `src/components/BoardCanvas.tsx`, `scripts/copy-board-fonts.mjs`, `tests/e2e/drawing.ts`
- Create, then delete in Step 8: `src/app/board-trial/page.tsx`, `tests/e2e/boardTrial.spec.ts`
- Modify: `package.json`, `package-lock.json`, `.gitignore`, and `next.config.ts` only if its `*.css` rule breaks Excalidraw's styles

**Interfaces:**
- Produces, in `scene.ts` (no imports, so the browser can use it cheaply):

```ts
export interface BoardElement { id: string; type: string; fileId?: string | null; [key: string]: unknown }
export interface Scene { elements: BoardElement[]; background: string | null }
export interface Board extends Scene { version: string | null }
/** An image as the canvas holds it. */
export interface BoardFile { id: string; mimeType: string; dataURL: string; created: number }
```

- Produces, in `BoardCanvas.tsx`:

```ts
export interface CanvasHandle {
  /** Replaces the drawing and clears the undo history. Does not count as an edit. */
  show(scene: Scene): void;
  addFiles(files: BoardFile[]): void;
}
export default function BoardCanvas(props: {
  initial: Scene;
  onReady: (canvas: CanvasHandle) => void;
  /** Only for real changes, with every image the canvas holds by ID. */
  onEdit: (scene: Scene, files: Record<string, BoardFile>) => void;
}): React.ReactElement
```

- Produces, in `tests/e2e/drawing.ts`: `draw(p: Page): Promise<void>` (one pen stroke in the middle of the canvas) and `pasteImage(p: Page): Promise<void>` (a small generated PNG, sent as a `ClipboardEvent` on `document` with a `DataTransfer` file). Excalidraw ignores a paste unless the canvas has focus and the pointer was last over it. The pen stays selected after `draw`, so press V before clicking an empty spot. Otherwise the click leaves a dot.

- [ ] **Step 1: Create the branch, commit the spec and this plan, install, and copy the fonts**

`git switch -c whiteboard`, then `git add docs && git commit -m "Design and plan the whiteboard"`, then `npm install --save-exact @excalidraw/excalidraw@0.18.1`. `copy-board-fonts.mjs` copies `node_modules/@excalidraw/excalidraw/dist/prod/fonts` to `public/excalidraw/fonts`. Add it as `postinstall` and add `/public/excalidraw/` to `.gitignore`. Run `npm install` and check that `public/excalidraw/fonts/Excalifont` exists and `git status` does not list it.

- [ ] **Step 2: Write the trial test**

The trial page keeps `window.trial = { edits, scene, files }` up to date from `onEdit`.

```ts
test("the canvas draws, takes a pasted image and uses our own fonts", async ({ page }) => {
  const outside: string[] = [], fonts: string[] = [], errors: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith("http") && !r.url().startsWith("http://localhost:")) outside.push(r.url());
    if (r.url().includes("/excalidraw/fonts/")) fonts.push(r.url());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const types = () => page.evaluate(() => window.trial.scene?.elements.map((e) => e.type) ?? []);

  await page.goto("/board-trial");
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.trial.edits)).toBe(0);

  await draw(page);
  await expect.poll(types).toEqual(["freedraw"]);
  await pasteImage(page);
  await expect.poll(types).toEqual(["freedraw", "image"]);
  expect(await page.evaluate(() => Object.values(window.trial.files)[0].dataURL)).toMatch(/^data:image\/png/);

  const before = await page.evaluate(() => window.trial.edits);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.trial.edits)).toBe(before);

  await page.keyboard.press("t");
  await page.mouse.click(300, 400);
  await page.keyboard.type("two pointers");
  await page.keyboard.press("Escape");
  await expect.poll(types).toContain("text");
  expect(fonts.length).toBeGreaterThan(0);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
  await page.screenshot({ path: "test-results/shots/board-trial.png" });
});
```

- [ ] **Step 3: Run it to make sure it fails**

Run: `npx playwright test boardTrial`
Expected: FAIL, because `/board-trial` is a 404. (Needs Postgres installed. If `initdb` is missing, ask before installing it.)

- [ ] **Step 4: Write `BoardCanvas` and the trial page**

- The page is a client component that loads `BoardCanvas` with `next/dynamic` and `ssr: false`.
- Set `window.EXCALIDRAW_ASSET_PATH = "/excalidraw/"` before Excalidraw is imported.
- Count a change only when `hashElementsVersion` of the elements that are not deleted, or `viewBackgroundColor`, differs from the last one seen. The first `onChange` only sets the starting point, and so does `show()`.
- Leave out image elements whose `fileId` is still empty.
- `show()` uses `restoreElements`, `updateScene` with `CaptureUpdateAction.NEVER`, then `history.clear()`.
- `theme` follows `prefers-color-scheme` while open. `validateEmbeddable={false}`.
- `MainMenu` holds only: open, save to file, save as image, clear, background, help.
- Hide `.default-sidebar-trigger`, the shape library.

- [ ] **Step 5: If styles are wrong or the build fails on CSS, narrow the rule in `next.config.ts`** so that Tailwind's loader does not run on files in `node_modules`. Otherwise leave the file alone.

- [ ] **Step 6: Run the trial again and look at the screenshot**

Run: `npx playwright test boardTrial`
Expected: PASS, and the screenshot shows Excalidraw's toolbar laid out normally with the stroke, image and text.

- [ ] **Step 7: Open the trial page under `npm run dev` too**, because Excalidraw gives development builds other files. Expected: it draws and looks the same, with no errors in the console.

- [ ] **Step 8: Delete the trial page and its test, check, commit**

Run: `npm run typecheck && npm run lint && npm test`
Expected: all pass.

```bash
git add -A && git commit -m "Add the whiteboard canvas and its fonts"
```

---

### Task 2: Boards in the database

**Files:**
- Create: `src/db/lock.ts`, `src/db/boards.ts`, `drizzle/0004_boards.sql` (generated), `tests/unit/boards.test.ts`
- Modify: `src/db/schema.ts`, `src/db/store.ts` (its `lock` moves to `lock.ts` unchanged), `src/lib/board/scene.ts`, `tests/unit/isolation.test.ts`

**Interfaces:**
- Consumes: `BoardElement`, `Board` from Task 1.
- Produces, in `scene.ts`: `imagesIn(elements: BoardElement[]): string[]` (the distinct `fileId`s of elements with type `image`) and `withoutImages(scene: Scene, files: ReadonlySet<string>): Scene`.
- Produces, in `boards.ts`:

```ts
/** `version` is the new one, made by the browser. */
export interface BoardSave { base: string | null; version: string; elements: BoardElement[]; background: string | null }
export type Saved =
  | { status: "saved"; version: string | null }
  | { status: "conflict"; version: string | null }
  | { status: "missing"; files: string[] }
  | { status: "gone" };
export const DATABASE_LIMIT = 800_000_000;
export function boardIds(db: Db, user: number): Promise<number[]>
export function findItem(db: Db, user: number, problem: number): Promise<{ id: number; title: string; link: string | null } | null>
/** Empty for an item without a board, and null when the item is not the person's. */
export function loadBoard(db: Db, user: number, problem: number): Promise<Board | null>
export function saveBoard(db: Db, user: number, problem: number, save: BoardSave, now?: Date): Promise<Saved>
export function loadImage(db: Db, user: number, problem: number, file: string): Promise<{ mimeType: string; bytes: Uint8Array } | null>
export function saveImage(db: Db, user: number, problem: number, file: string, image: { mimeType: string; bytes: Uint8Array }, now?: Date, limit?: number): Promise<"stored" | "gone" | "full">
```

- [ ] **Step 1: Write the failing tests**

`boards.test.ts` imports items X and Y for person 1, with `save(base, elements, problem = id.X)` (a new random version each time) and `load(problem = id.X)` as short helpers, `version(r)` for the version in a saved answer, `stroke(id)` = `{ id, type: "freedraw" }`, `picture(id, fileId)` = `{ id, type: "image", fileId }`, and `PNG` = `{ mimeType: "image/png", bytes: new Uint8Array([137, 80, 0, 255]) }`.

```ts
it("is empty until something is drawn, and then loads again", async () => {
  expect(await load()).toEqual({ version: null, elements: [], background: null });
  expect(await boards.boardIds(db, ME)).toEqual([]);
  const r = await save(null, [stroke("a")]);
  expect(r).toEqual({ status: "saved", version: expect.any(String) });
  expect(await load()).toMatchObject({ elements: [stroke("a")] });
  expect(await boards.boardIds(db, ME)).toEqual([id.X]);
});
it("refuses a save made from an outdated version", async () => {
  const first = await version(save(null, [stroke("a")]));
  const second = await version(save(first, [stroke("b")]));
  expect(await save(first, [stroke("c")])).toEqual({ status: "conflict", version: second });
  expect(await save(null, [stroke("c")])).toEqual({ status: "conflict", version: second });
  expect((await load())!.elements).toEqual([stroke("b")]);
});
it("stores the version the browser made", async () => {
  const v = crypto.randomUUID();
  expect(await boards.saveBoard(db, ME, id.X, { base: null, version: v, elements: [stroke("a")], background: null })).toEqual({ status: "saved", version: v });
  expect((await load())!.version).toBe(v);
});
it("refuses an old tab after the board was cleared and drawn anew", async () => {
  const first = await version(save(null, [stroke("a")]));
  expect(await save(first, [])).toEqual({ status: "saved", version: null });
  const anew = await version(save(null, [stroke("b")]));
  expect(anew).not.toBe(first);
  expect(await save(first, [stroke("c")])).toEqual({ status: "conflict", version: anew });
});
it("names missing images and saves nothing until they are stored", async () => {
  expect(await save(null, [picture("p", "f1"), picture("q", "f1")])).toEqual({ status: "missing", files: ["f1"] });
  expect((await load())!.version).toBeNull();
  expect(await boards.saveImage(db, ME, id.X, "f1", PNG)).toBe("stored");
  expect(await boards.saveImage(db, ME, id.X, "f1", PNG)).toBe("stored");
  expect(await save(null, [picture("p", "f1")])).toMatchObject({ status: "saved" });
  const stored = (await boards.loadImage(db, ME, id.X, "f1"))!;
  expect([stored.mimeType, ...stored.bytes]).toEqual(["image/png", 137, 80, 0, 255]);
});
it("deletes images the board no longer uses, and everything once it is empty", async () => {
  await boards.saveImage(db, ME, id.X, "f1", PNG);
  await boards.saveImage(db, ME, id.X, "f2", PNG);
  const v = await version(save(null, [picture("p", "f1")]));
  expect(await boards.loadImage(db, ME, id.X, "f2")).toBeNull();
  await save(v, []);
  expect(await boards.loadImage(db, ME, id.X, "f1")).toBeNull();
  expect(await boards.boardIds(db, ME)).toEqual([]);
});
it("keeps one image per board", async () => {
  await boards.saveImage(db, ME, id.X, "f1", PNG);
  expect(await save(null, [picture("p", "f1")], id.Y)).toEqual({ status: "missing", files: ["f1"] });
});
it("keeps text that Postgres cannot hold as a plain value", async () => {
  const text = { id: "t", type: "text", text: "a\u0000b \ud83d" };
  expect(await save(null, [text])).toMatchObject({ status: "saved" });
  expect((await load())!.elements).toEqual([text]);
});
it("takes no new images once the database is nearly full", async () => {
  await boards.saveImage(db, ME, id.X, "f1", PNG);
  expect(await boards.saveImage(db, ME, id.X, "f2", PNG, T, 0)).toBe("full");
  expect(await boards.saveImage(db, ME, id.X, "f1", PNG, T, 0)).toBe("stored");
});
```

Add to `isolation.test.ts`, with a board and an image on A's item Z:

```ts
it("cannot read or write the first person's board or images", async () => {
  const mine = await boards.loadBoard(db, A, a.Z);
  expect(await boards.loadBoard(db, B, a.Z)).toBeNull();
  expect(await boards.findItem(db, B, a.Z)).toBeNull();
  expect(await boards.saveBoard(db, B, a.Z, { base: mine!.version, version: crypto.randomUUID(), elements: [], background: null })).toEqual({ status: "gone" });
  expect(await boards.loadImage(db, B, a.Z, "f1")).toBeNull();
  expect(await boards.saveImage(db, B, a.Z, "f9", PNG)).toBe("gone");
  expect(await boards.boardIds(db, B)).toEqual([]);
  // Y has no board, so only the link between item and owner can refuse this.
  await expect(db.execute(sql`insert into boards values (${B}, ${a.Y}, 'v', '[]', null, now())`)).rejects.toThrow();
  expect(await boards.loadBoard(db, A, a.Z)).toEqual(mine);
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run tests/unit/boards.test.ts tests/unit/isolation.test.ts`
Expected: FAIL, `@/db/boards` not found.

- [ ] **Step 3: Add the tables to `schema.ts` and generate the migration**

`elements` is `json`, not `jsonb`, because `jsonb` refuses null characters and half emojis.

```ts
const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea", toDriver: (v) => Buffer.from(v) });

/** One drawing per item. Opening a board creates nothing, and an empty one is deleted. */
export const boards = pgTable("boards", {
  userId: owner(),
  problemId: integer("problem_id").primaryKey(),
  /** New and random on every save, so an old tab can never pass for a current one. */
  version: text("version").notNull(),
  elements: json("elements").$type<BoardElement[]>().notNull(),
  background: text("background"),
  updatedAt: at("updated_at").notNull(),
}, (t) => [
  index("boards_user").on(t.userId),
  foreignKey({ name: "boards_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("restrict"),
]);

export const boardImages = pgTable("board_images", {
  userId: owner(),
  problemId: integer("problem_id").notNull(),
  /** Excalidraw's ID, a hash of what is in the image. */
  fileId: text("file_id").notNull(),
  mimeType: text("mime_type").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: at("created_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.problemId, t.fileId] }),
  index("board_images_user").on(t.userId),
  // An upload that never reached a board must not keep its item from being deleted.
  foreignKey({ name: "board_images_own_problem", columns: [t.userId, t.problemId], foreignColumns: [problems.userId, problems.id] }).onDelete("cascade"),
]);
```

Run: `npm run db:generate -- --name boards`
Expected: `drizzle/0004_boards.sql` with only `CREATE TABLE`, `ADD CONSTRAINT` and `CREATE INDEX` for these two tables.

- [ ] **Step 4: Write `lock.ts`, `boards.ts` and the two functions in `scene.ts`**

`saveBoard` runs in one transaction under the person's lock, in the spec's order: item, version, missing images, write, delete unused images. `saveImage` answers "stored" for an image it already has, then compares `pg_database_size(current_database())` with `limit`.

- [ ] **Step 5: Run the tests, then commit**

Run: `npm test && npm run typecheck && npm run lint`
Expected: all pass.

```bash
git add -A && git commit -m "Keep a board and its images for each item"
```

---

### Task 3: Items with a board are kept

**Files:**
- Modify: `src/db/store.ts` (`Loaded`, `loadAll`, `planMerge`, `deleteProblem`), `src/lib/import/merge.ts`, `src/app/actions.ts` (`deleteProblem`), `src/components/ImportPanel.tsx:206`, `src/components/SheetPicker.tsx:63`
- Test: `tests/unit/sheets.test.ts`, `tests/unit/import.test.ts`, `tests/unit/store.test.ts`, `tests/unit/isolation.test.ts`, `tests/unit/actions.test.ts`

**Interfaces:**
- Consumes: `boardIds`, `saveBoard` from Task 2.
- Produces: `Loaded.boards: number[]`; `StoredProblem.keep: boolean` in place of `attempted` (has results, was done before, or has a board); `deleteProblem(...): Promise<"deleted" | "kept" | "board">`, where "kept" covers everything that returned `false` before.

- [ ] **Step 1: Write the failing tests**

Change the existing `deleteProblem` checks from `true` and `false` to `"deleted"` and `"kept"`, and `attempted` in `import.test.ts` to `keep`. Add to `sheets.test.ts`, where P and Q are only in sheet B and have no results:

```ts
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
```

In `actions.test.ts`, deleting an item with a board answers exactly `This problem has a board. Clear the board first, then delete it.`

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run tests/unit/sheets.test.ts tests/unit/actions.test.ts`
Expected: FAIL. The import fails on the `boards_own_problem` link, and `boards` is missing from `loadAll`.

- [ ] **Step 3: Change the store, the merge and the action** as the Interfaces say. In `deleteProblem`, results are checked before the board, and both before anything is written.

- [ ] **Step 4: Change the two texts**

- `ImportPanel`: `3 items with results or a board are not in this list. They are kept.` For one: `1 item with results or a board is not in this list. It is kept.`
- `SheetPicker`: `Delete the sheet "<name>"? Open items that are in no other sheet are deleted with it, except those with a board. Your results stay.`

- [ ] **Step 5: Run the tests, then commit**

Run: `npm test && npm run typecheck && npm run lint`
Expected: all pass.

```bash
git add -A && git commit -m "Never delete an item that has a board"
```

---

### Task 4: Routes to load and save

**Files:**
- Create: `src/lib/board/check.ts`, `src/app/api/board/[problem]/route.ts`, `src/app/api/board/[problem]/images/[file]/route.ts`, `tests/unit/boardRoutes.test.ts`
- Modify: `tests/e2e/access.spec.ts`

**Interfaces:**
- Consumes: everything Task 2 produces, and `currentUser()`.
- Produces, in `check.ts` (server only, uses zod): `SCENE_BYTES = 4_000_000`, `IMAGE_BYTES = 4 * 1024 * 1024`, `IMAGE_TYPES` (`image/` + `svg+xml`, `png`, `jpeg`, `gif`, `webp`, `bmp`, `x-icon`, `avif`, `jfif`), `FILE_ID = /^[\w-]{1,100}$/`, and `saveInput`, a zod schema for `BoardSave`: each element keeps its other fields, `id` is 1 to 100 characters, `type` 1 to 40, `background` up to 40, `base` and `version` are UUIDs (`base` may be null), and an image's `fileId` must match `FILE_ID`.
- Produces these answers, all with `cache-control: no-store` unless noted:

| Request | Answers |
|---|---|
| `GET /api/board/[problem]` | 200 `Board`; 204 when `?have=` equals the current version |
| `PUT /api/board/[problem]` | 200 `{ version }`; 409 `{ version }`; 422 `{ missing: string[] }`; 400 bad input; 413 over `SCENE_BYTES` |
| `GET …/images/[file]` | 200 bytes with the headers below; 404 |
| `PUT …/images/[file]` | 204; 413 over `IMAGE_BYTES`; 415 other type; 400 bad ID or no bytes; 507 full |
| All four | 401 without a login; 404 for an item that is not theirs or an ID that is not a positive number |

- [ ] **Step 1: Write the failing tests**

`boardRoutes.test.ts` mocks `next/headers` and `@/db` as `actions.test.ts` does, and calls the exported `GET` and `PUT` with `{ params: Promise.resolve({ … }) }`.

Test names, each asserting the statuses and bodies in the table:
- `"all four refuse someone who is not logged in"`
- `"all four answer 404 for another person's item and for a bad ID"`, with IDs `"999"`, `"0"`, `"abc"` and person 1's item
- `"saves, loads, and answers 204 when nothing is newer"`
- `"answers 409 with the current version, and 422 with the missing images"`
- `"refuses a drawing that is too big or malformed"`: a 4,000,001 byte body is 413; `{}`, `"not json"`, an element without `id`, and a `fileId` of `"../x"` are 400
- `"keeps an element's other fields"`: `{ id: "a", type: "freedraw", points: [[0, 0], [5, 5]] }` comes back equal
- `"refuses an image of the wrong type or size"`: `text/html` is 415, 4 × 1024 × 1024 + 1 bytes is 413, an empty body is 400

```ts
it("sends an image so that it cannot run code as this site", async () => {
  const r = await getImage(item, "f1");
  expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG.bytes);
  expect(Object.fromEntries(r.headers)).toMatchObject({
    "content-type": "image/png",
    "content-disposition": "attachment",
    "content-security-policy": "default-src 'none'; sandbox",
    "cache-control": "private, max-age=31536000, immutable",
    vary: "Cookie",
  });
});
```

In `access.spec.ts`, add `GET /api/board/1` and `GET /api/board/1/images/x` as 401.

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run tests/unit/boardRoutes.test.ts`
Expected: FAIL, route modules not found.

- [ ] **Step 3: Write `check.ts` and both route files.** Check `content-length` before reading the body and the real length after. Measure the drawing in bytes of the request body.

- [ ] **Step 4: Run the tests, then commit**

Run: `npm test && npm run typecheck && npm run lint && npx playwright test access`
Expected: all pass.

```bash
git add -A && git commit -m "Load and save boards over four routes"
```

---

### Task 5: Boards in the backup

**Files:**
- Create: `src/lib/backup.ts`, `tests/unit/backup.test.ts`
- Modify: `src/app/api/export/route.ts`, `src/db/boards.ts`, `src/app/(app)/settings/page.tsx:31`

**Interfaces:**
- Consumes: `exportAll` (unchanged), `loadBoard`, `loadImage`, `boardIds`.
- Produces: `imageKeys(db: Db, user: number): Promise<{ problemId: number; fileId: string }[]>` in `boards.ts`, and `backupParts(db: Db, user: number): AsyncGenerator<string>`.

- [ ] **Step 1: Write the failing tests**

```ts
const backup = async (user: number) => JSON.parse((await Array.fromAsync(backupParts(db, user))).join(""));

it("adds boards and images to everything that was there", async () => {
  const r = await backup(ME);
  expect(r).toMatchObject(JSON.parse(JSON.stringify(await store.exportAll(db, ME))));
  expect(r.boards).toEqual([{ problemId: id.X, version: expect.any(String), elements: [picture("p", "f1")], background: "#fff" }]);
  expect(r.boardImages).toEqual([{ problemId: id.X, fileId: "f1", mimeType: "image/png", base64: "iVAA/w==" }]);
});
it("is valid without any boards, and holds nothing of another person's", async () => {
  expect(await backup(OTHER)).toMatchObject({ problems: [], boards: [], boardImages: [] });
});
it("sends each board and image as its own piece", async () => {
  const pieces = await Array.fromAsync(backupParts(db, ME));
  expect(pieces.filter((p) => p.includes('"base64"'))).toHaveLength(1);
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run tests/unit/backup.test.ts`
Expected: FAIL, `@/lib/backup` not found.

- [ ] **Step 3: Write `backupParts` and stream it from the route**

Load one board or image at a time. Use the `pull` pattern from the Next.js route handler guide, so a failure breaks the download off. Headers stay as they are. The text in Settings becomes `Download your plan, results, study time and boards as one JSON file.`

- [ ] **Step 4: Run the tests, then commit**

Run: `npm test && npm run typecheck && npm run lint && npx playwright test tracker accounts access`
Expected: all pass. The existing browser tests read the backup.

```bash
git add -A && git commit -m "Include boards in the backup"
```

---

### Task 6: The saver

**Files:**
- Create: `src/lib/board/saver.ts`, `src/lib/board/client.ts`, `src/lib/board/session.ts`, `tests/unit/saver.test.ts`, `tests/unit/boardClient.test.ts`, `tests/unit/boardSession.test.ts`

**Interfaces:**
- Consumes: `Scene`, `Board`, `BoardFile`, `imagesIn`, `withoutImages`.
- Produces, in `saver.ts` (no React, no Excalidraw, no `fetch`):

```ts
export type SaveResult =
  | { kind: "saved" | "conflict"; version: string | null }
  | { kind: "missing"; files: string[] }
  | { kind: "tooBig" | "loggedOut" | "gone" | "failed" };
export type UploadResult = { kind: "stored" | "loggedOut" | "gone" | "failed" } | { kind: "refused"; reason: string };
export interface BoardApi {
  save(base: string | null, version: string, scene: Scene): Promise<SaveResult>;
  upload(file: string): Promise<UploadResult>;
}
export interface SaverState {
  /** "saving" also covers the short wait before a save. */
  status: "saved" | "saving" | "notSaved";
  problem: "conflict" | "tooBig" | "loggedOut" | "gone" | "failed" | null;
  /** Why an image that is still on the board was not saved. */
  refused: string | null;
}
export interface Saver {
  changed(): void;
  /** Saves now if anything is unsaved: the page is being hidden, came back, or is online again. */
  flush(): void;
  /** After a conflict: save over the version the server named. */
  keepMine(): void;
  /** Another version was put on the canvas. Drops what was unsaved. */
  loaded(version: string | null): void;
  /** False once the item is gone, because nothing can be saved then. */
  unsaved(): boolean;
  version(): string | null;
  /** When everything is saved, or saving has hit a problem. */
  settled(): Promise<void>;
  /** Saves nothing more. */
  stop(): void;
}
export function createSaver(options: { api: BoardApi; version: string | null; read: () => Scene; onState: (s: SaverState) => void; newVersion?: () => string }): Saver
```

- Produces, in `client.ts`: `boardApi(problem: number, file: (id: string) => BoardFile | undefined): BoardApi`, `fetchBoard(problem: number, have: string | null): Promise<Board | "same" | "loggedOut" | "gone" | "failed">`, `fetchImage(problem: number, file: string): Promise<BoardFile | null>`.

- Produces, in `session.ts`, which keeps open boards outside React so that leaving the screen loses nothing:

```ts
export interface Session {
  saver: Saver;
  /** The latest drawing and every image the canvas holds. The screen keeps them up to date. */
  scene: Scene;
  files: Record<string, BoardFile>;
  state(): SaverState;
  subscribe(listener: () => void): () => void;
}
export function startSession(problem: number, board: Board, api?: BoardApi): Session
/** Waits for a board's last save. Returns its session if changes are still unsaved, otherwise forgets it. */
export function resumeSession(problem: number): Promise<Session | null>
/** Stops a board's saver and forgets its changes. */
export function dropSession(problem: number): void
```

The first `startSession` also adds the page's listeners, which cover every session: hiding the page and `online` call `flush()`, and `beforeunload` asks while any session is unsaved.

**A 409 can name this tab's own save**, when that save arrived but its answer was lost. The saver remembers the versions it sent since the last answer that said "saved". If the 409 names one of them, or names `null` and one of those saves was empty, it takes that as its base and saves again at once, without the `conflict` state.

What happens after each problem:

| Problem | Tried again |
|---|---|
| `failed` | After 2, 4, 8, 16, 30, 30 … seconds, and on `flush()` |
| `tooBig` | After the next change |
| `loggedOut` | After the next change, and on `flush()` |
| `conflict` | Only after `keepMine()` or `loaded()` |
| `gone` | Never |

- [ ] **Step 1: Write the failing saver tests**, with `vi.useFakeTimers()` `newVersion` giving `v1`, `v2`, …, and a fake `BoardApi` that records calls and answers from a list (by default `saved` with the version it was sent).

```ts
it("waits a second after the last change, then saves once", async () => {
  s.changed(); await tick(900); s.changed(); await tick(999);
  expect(api.saves).toHaveLength(0);
  expect(state().status).toBe("saving");
  await tick(1);
  expect(api.saves).toMatchObject([{ base: null, version: "v1", scene: now() }]);
  expect(state()).toEqual({ status: "saved", problem: null, refused: null });
});
it("saves every 10 seconds while drawing goes on", async () => {
  for (let i = 0; i < 25; i++) { s.changed(); await tick(500); }
  expect(api.saves).toHaveLength(1);
});
it("never runs two saves at once, and sends what changed meanwhile next", async () => {
  const first = api.hold();
  s.changed(); s.flush(); s.changed(); s.flush(); await tick(5000);
  expect(api.saves).toHaveLength(1);
  first.release({ kind: "saved", version: "v1" }); await tick(1000);
  expect(api.saves.map((x) => x.base)).toEqual([null, "v1"]);
});
it("tries again at growing gaps, and at once when back online", async () => {
  api.answer(...Array(7).fill({ kind: "failed" }));
  s.changed(); await tick(1000);
  expect(state()).toMatchObject({ status: "notSaved", problem: "failed" });
  for (const [i, gap] of [2, 4, 8, 16, 30, 30].entries()) {
    await tick(gap * 1000 - 1); expect(api.saves).toHaveLength(i + 1);
    await tick(1); expect(api.saves).toHaveLength(i + 2);
  }
  s.flush(); await tick(0);
  expect(state().status).toBe("saved");
});
it("uploads what is missing, then saves again", async () => {
  api.answer({ kind: "missing", files: ["f1", "f2"] });
  s.changed(); await tick(1000);
  expect(api.uploads).toEqual(["f1", "f2"]);
  expect(api.saves).toHaveLength(2);
  expect(state().status).toBe("saved");
});
it("saves the rest when an image is refused, until that image is gone", async () => {
  drawing = [stroke("a"), picture("p", "f1")];
  api.answer({ kind: "missing", files: ["f1"] });
  api.answerUpload({ kind: "refused", reason: "This image is over 4 MB." });
  s.changed(); await tick(1000);
  expect(api.saves[1].scene.elements).toEqual([stroke("a")]);
  expect(state()).toEqual({ status: "saved", problem: null, refused: "This image is over 4 MB." });
  drawing = [stroke("a")]; s.changed(); await tick(1000);
  expect(state().refused).toBeNull();
});
it("stops and asks after a conflict, then saves over the named version", async () => {
  api.answer({ kind: "conflict", version: "theirs" });
  s.changed(); await tick(1000); s.changed(); s.flush(); await tick(60_000);
  expect(api.saves).toHaveLength(1);
  expect(state()).toMatchObject({ status: "notSaved", problem: "conflict" });
  s.keepMine(); await tick(0);
  expect(api.saves[1].base).toBe("theirs");
});
it("goes on from its own save when the answer was lost", async () => {
  api.answer({ kind: "failed" }, { kind: "conflict", version: "v1" });
  s.changed(); await tick(1000); await tick(2000);
  expect(api.saves.map((x) => x.base)).toEqual([null, null, "v1"]);
  expect(state()).toEqual({ status: "saved", problem: null, refused: null });
  expect(seen.some((x) => x.problem === "conflict")).toBe(false);
});
it("does the same after clearing the board, but still asks about another device's save", async () => {
  drawing = [];
  api.answer({ kind: "failed" }, { kind: "conflict", version: null }, { kind: "saved", version: null });
  s.changed(); await tick(3000);
  expect(state().status).toBe("saved");
  api.answer({ kind: "failed" }, { kind: "conflict", version: "theirs" });
  s.changed(); await tick(3000);
  expect(state().problem).toBe("conflict");
});
it("drops unsaved changes when the other version is loaded", async () => {
  api.answer({ kind: "conflict", version: "theirs" });
  s.changed(); await tick(1000); s.loaded("theirs"); await tick(60_000);
  expect(api.saves).toHaveLength(1);
  expect([s.unsaved(), s.version(), state().status]).toEqual([false, "theirs", "saved"]);
});
it("gives up for good when the item is gone", async () => {
  api.answer({ kind: "gone" });
  s.changed(); await tick(1000); s.changed(); s.flush(); await tick(60_000);
  expect(api.saves).toHaveLength(1);
  expect(state().problem).toBe("gone");
});
```

Also, in the same style: `"a drawing that is too big is tried again only after a change"`, `"after a logout, flush tries again"`, `"flush without changes saves nothing"`, `"settled waits for the save, and ends on a failure"`, and `"stop ends the retries"`. `seen` holds every state reported.

In `boardSession.test.ts`, with the same fake `BoardApi`: `"a saved session is forgotten"`, `"an unsaved one comes back with its drawing, images and problem"`, and `"a dropped one stops saving"`.

- [ ] **Step 2: Write the failing client tests**, with a stubbed `fetch`. One table test maps each answer of Task 4 to its result, including a rejected `fetch` and a 500 as `failed`. Upload reasons, exactly:
  - 413: `This image is over 4 MB.`
  - 415 and 400: `This kind of image cannot be saved.`
  - 507: `There is no room for more images.`
  - An image the canvas does not hold: `This image could not be read.`

- [ ] **Step 3: Run them to make sure they fail**

Run: `npx vitest run tests/unit/saver.test.ts tests/unit/boardClient.test.ts tests/unit/boardSession.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 4: Write `saver.ts`, `client.ts` and `session.ts`.** `read()` is called when a save starts, not when a change is reported. An upload that fails or meets a logout ends the save with that same problem.

- [ ] **Step 5: Run the tests, then commit**

Run: `npm test && npm run typecheck && npm run lint`
Expected: all pass.

```bash
git add -A && git commit -m "Decide when a board is saved, tried again or asked about"
```

---

### Task 7: The board screen

**Files:**
- Create: `src/app/board/[problem]/page.tsx`, `src/components/Board.tsx`, `src/components/BoardLink.tsx`
- Modify: `tests/e2e/tracker.spec.ts`, `tests/e2e/access.spec.ts`

**Interfaces:**
- Consumes: `findItem`, `BoardCanvas`, `startSession`, `resumeSession`, `dropSession`, `fetchBoard`, `fetchImage`, `isLesson`.
- Produces: `Board({ item }: { item: { id: number; title: string; link: string | null; lesson: boolean } })`, and in `BoardLink.tsx`: `BoardLink({ item, title, filled, className }: { item: number; title: string; filled: boolean; className?: string })` and `cameFromApp(): boolean`, which is true once a `BoardLink` was followed since the page was loaded.

- [ ] **Step 1: Write the failing browser tests**

Add them to `tracker.spec.ts` after `"a link to a sheet that is gone opens the active one"`, because that file owns the owner's plan. `boardOf(title)` finds the item's ID with `sql()`, and `saved(id)` reads `GET /api/board/<id>` through `laptop.request`.

```ts
test("opening a board without drawing stores nothing", async () => {
  const id = await boardOf("Merge Intervals");
  await page.goto(`/board/${id}`);
  await expect(page.getByRole("heading", { name: "Merge Intervals" })).toBeVisible();
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await sql("select 1 from boards")).toEqual([]);
});
test("a board keeps a drawing and a pasted image", async () => {
  const id = await boardOf("Merge Intervals");
  await draw(page);
  await pasteImage(page);
  await expect.poll(async () => (await saved(id)).elements.map((e) => e.type)).toEqual(["freedraw", "image"]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const image = page.waitForResponse((r) => r.url().includes(`/api/board/${id}/images/`));
  await page.reload();
  expect((await image).status()).toBe(200);
  await page.screenshot({ path: "test-results/shots/board.png" });
});
test("a stroke made just before leaving is there on return", async () => {
  const id = await boardOf("Merge Intervals");
  await draw(page);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await expect.poll(async () => (await saved(id)).elements.length).toBe(3);
  await draw(page);
  await expect.poll(async () => (await saved(id)).elements.length).toBe(4);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});
test("two open tabs lead to a question", async () => {
  const id = await boardOf("Merge Intervals");
  const other = await laptop.newPage();
  await other.goto(`/board/${id}`);
  await expect(other.locator(".excalidraw canvas").first()).toBeVisible();
  await draw(page);
  await expect.poll(async () => (await saved(id)).elements.length).toBe(5);
  await draw(other);
  const ask = other.getByRole("alertdialog");
  await expect(ask).toContainText("This board was changed on another device.");
  await ask.getByRole("button", { name: "Load the other one" }).click();
  await expect(ask).toHaveCount(0);
  await expect(other.getByText("Saved", { exact: true })).toBeVisible();
  expect((await saved(id)).elements).toHaveLength(5);
  await draw(other);
  await draw(other);
  await expect.poll(async () => (await saved(id)).elements.length).toBe(7);
  // This tab still has the five from before, plus one.
  await draw(page);
  await page.getByRole("button", { name: "Keep mine" }).click();
  await expect.poll(async () => (await saved(id)).elements.length).toBe(6);
  await other.close();
});
test("a save whose answer is lost is not taken for another device", async () => {
  const id = await boardOf("Merge Intervals");
  const before = (await saved(id)).elements.length;
  let lost = false;
  await page.route(`**/api/board/${id}`, async (r) => {
    if (lost || r.request().method() !== "PUT") return r.continue();
    lost = true;
    await r.fetch();
    await r.abort();
  });
  await draw(page);
  await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect((await saved(id)).elements).toHaveLength(before + 1);
  await page.unroute(`**/api/board/${id}`);
});
test("unsaved changes survive leaving the board and coming back", async () => {
  const id = await boardOf("Merge Intervals");
  const before = (await saved(id)).elements.length;
  // Moves within the site, so the page is never loaded afresh.
  await page.getByRole("link", { name: "Back" }).click();
  await page.goBack();
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await page.route(`**/api/board/${id}`, (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
  await draw(page);
  await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
  await page.unroute(`**/api/board/${id}`);
  await expect.poll(async () => (await saved(id)).elements.length, { timeout: 20_000 }).toBe(before + 1);

  await page.route(`**/api/board/${id}`, (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
  await draw(page);
  await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.unroute(`**/api/board/${id}`);
  await page.goBack();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect((await saved(id)).elements).toHaveLength(before + 1);
});
test("a board that does not load can be tried again", async () => {
  await page.route("**/api/board/*", (r) => r.abort());
  await page.goto(`/board/${await boardOf("Merge Intervals")}`);
  await expect(page.getByText("This board did not load.")).toBeVisible();
  await expect(page.locator(".excalidraw")).toHaveCount(0);
  await page.unroute("**/api/board/*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
});
```

Add `/board/<id>` to the paths in the `pages fit on a …` loop, and `/board/1` to the pages in `access.spec.ts` that lead to `/login`.

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx playwright test tracker access`
Expected: the new tests FAIL with a 404 page.

- [ ] **Step 3: Write the page and `BoardLink`.** The page calls `requireUser()`, then `findItem()`, then `notFound()`. It fills the screen (`h-dvh`) with the bar on top, clear of the notch.

- [ ] **Step 4: Write `Board`**

- Start with `resumeSession()`. If it returns a session, show its drawing, images and problem. Otherwise load the board, call `startSession()`, show the canvas, then fetch its images and add each as it arrives.
- On return: `flush()` if anything is unsaved, otherwise `fetchBoard` with the current version, and `show()` plus `loaded()` if it is newer and nothing was drawn meanwhile.
- On unmount: `flush()`, and `router.refresh()` once `settled()`, so the button on Today is right. The session stays.
- Back is a link named "Back" to `/`. When `cameFromApp()`, it goes one step back in history instead. While `problem` is set, other than `gone`, it first asks with `confirm()`, and then calls `dropSession()`: `Leave without saving? What you changed on this board will be lost.`
- Text, exactly:

| State | Text |
|---|---|
| Status | `Saved`, `Saving`, `Not saved` |
| `failed` | `Your changes are still here. Trying again.` |
| `tooBig` | `This board is too big to save. Remove something, and it saves again.` |
| `loggedOut` | `You are logged out. Log in again in another tab, then come back here.` |
| `gone` | `This item was deleted, so its board cannot be saved.` |
| `refused` | The reason from the saver |
| `conflict` | `This board was changed on another device.` with `Load the other one` and `Keep mine`, and below: `Loading the other one drops the changes you made here.` |
| Load failed | `This board did not load. Check your connection, then try again.` with `Try again`. After a logout or for a deleted item, the text above instead. |

- [ ] **Step 5: Run the tests and look at the screenshots** in `test-results/shots/` for phone, phone in dark mode, and laptop.

Run: `npx playwright test tracker access && npm test && npm run typecheck && npm run lint`
Expected: all pass. The bar, toolbar and canvas do not overlap in any screenshot.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "Add the board screen"
```

---

### Task 8: Buttons and documentation

**Files:**
- Modify: `src/components/ItemCard.tsx`, `src/components/PlanList.tsx`, `src/app/(app)/page.tsx`, `src/app/(app)/plan/page.tsx`, `README.md`, `CLAUDE.md`, `tests/e2e/tracker.spec.ts`

**Interfaces:**
- Consumes: `BoardLink` from Task 7, `Loaded.boards` from Task 3.
- Produces: `Item.board: boolean` and `PlanItem.board: boolean`.

- [ ] **Step 1: Write the failing test**, after the board tests. "What an index does" was finished today, so this also covers items that are done.

```ts
test("every item has a board button, filled in once something is on it", async () => {
  await page.goto("/");
  const button = page.getByRole("link", { name: /^Board for What an index does/ });
  await expect(button).toHaveAccessibleName("Board for What an index does");
  await button.click();
  await draw(page);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(button).toHaveAccessibleName("Board for What an index does, has notes");
  await page.goto("/plan");
  await page.getByLabel("Search your plan").fill("e");
  await expect(page.getByRole("link", { name: "Board for Merge Intervals, has notes" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Board for Threads and processes", exact: true })).toBeVisible();
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx playwright test tracker`
Expected: FAIL, no link with that name.

- [ ] **Step 3: Add the button**

- It reads "Board", with an icon that is an outline when the board is empty and filled when it is not.
- On the coloured panel it is a `btn btn-glass` beside "Log result". In the smaller cards it is a `btn-text` in the group at the right, also when the item is done. In Plan it comes before "Edit".

- [ ] **Step 4: Update the documentation**

- `README.md`: a short "Boards" section after "Sheets": one board per item, images, saves by itself, items with a board are never deleted, in the backup, and no new images above 800 MB (`DATABASE_LIMIT` in `src/db/boards.ts`).
- `CLAUDE.md`, How it fits together: what `src/db/boards.ts`, `src/lib/board/saver.ts` and `BoardCanvas.tsx` do, and that only `BoardCanvas` may import Excalidraw.
- `CLAUDE.md`, Rules that are easy to break: never delete an item that has a board; drawings stay out of `loadAll()`; `boards.elements` stays `json`, and why.

- [ ] **Step 5: Run everything, look at the screenshots, commit**

Run: `npm test && npm run typecheck && npm run lint && npm run test:e2e`
Expected: all pass, and Today and Plan still fit at 375 px.

```bash
git add -A && git commit -m "Open boards from Today and Plan"
```

---

## After the last task

Report what was built, and what was not checked: real iPhone Safari, and the live site. Going live follows the spec's list, and each step there needs a yes first.

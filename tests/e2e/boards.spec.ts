import { expect, test } from "@playwright/test";
import { canvas, personWithPlan, status } from "./boardPerson";
import { sql } from "./db";
import { draw, pasteImage, pictureShown } from "./drawing";

test.describe.configure({ mode: "serial" });

type Person = Awaited<ReturnType<typeof personWithPlan>>;
let laptop: Person["laptop"];
let page: Person["page"];
let id: Person["id"];
let stored: Person["stored"];
let count: Person["count"];

test.beforeAll(async ({ browser }) => { ({ laptop, page, id, stored, count } = await personWithPlan(browser, "rhea")); });
test.afterAll(() => laptop.close());

test("opening a board without drawing stores nothing", async () => {
  await page.goto(`/board/${id}`);
  await expect(page.getByRole("heading", { name: "Merge Intervals" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Open problem/ })).toHaveAttribute("href", "https://example.com/practice/merge");
  await expect(canvas(page)).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await sql(`select 1 from boards where problem_id = ${id}`)).toEqual([]);
  expect((await page.goto("/board/999999"))?.status()).toBe(404);
});

test("a board keeps a drawing and a pasted image", async () => {
  await page.goto(`/board/${id}`);
  await draw(page);
  await pasteImage(page);
  await expect.poll(async () => (await stored()).elements.map((e) => e.type)).toEqual(["freedraw", "image"]);
  await expect(status(page, "Saved")).toBeVisible();
  const { version } = await stored();
  const image = page.waitForResponse((r) => r.url().includes(`/api/board/${id}/images/`));
  await page.reload();
  expect((await image).status()).toBe(200);
  await expect.poll(() => pictureShown(page)).toBe(true);
  // Looking at a board must not count as a change.
  await page.waitForTimeout(2000);
  expect((await stored()).version).toBe(version);
  await page.screenshot({ path: "test-results/shots/board.png" });
});

test("a stroke made just before leaving is there on return", async () => {
  await draw(page);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(canvas(page)).toBeVisible();
  expect(await count()).toBe(3);
  await draw(page);
  await expect.poll(count).toBe(4);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("a board that does not load can be tried again", async () => {
  await page.route("**/api/board/*", (r) => r.abort());
  await page.goto(`/board/${id}`);
  await expect(page.getByText("This board did not load.")).toBeVisible();
  await expect(page.locator(".excalidraw")).toHaveCount(0);
  await page.unroute("**/api/board/*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(canvas(page)).toBeVisible();
});

test("every item has a board button, filled in once something is on it", async () => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Board for Merge Intervals, has notes" })).toBeVisible();
  const two = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Two Sum" }) });
  await two.getByRole("button", { name: "Log result" }).click();
  await two.getByText("Solved it alone").click();
  await two.getByText("4", { exact: true }).click();
  await two.getByRole("button", { name: "Save result" }).click();
  await expect(two.getByText("Done", { exact: true })).toBeVisible();

  // Notes on a solution are often made after it.
  const button = page.getByRole("link", { name: /^Board for Two Sum/ });
  await expect(button).toHaveAccessibleName("Board for Two Sum");
  await button.click();
  await draw(page);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(button).toHaveAccessibleName("Board for Two Sum, has notes");

  await page.goto("/plan");
  await page.getByLabel("Search your plan").fill("sum");
  await page.getByRole("link", { name: "Board for Two Sum, has notes" }).click();
  await expect(canvas(page)).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

test("an item with a board is not deleted", async () => {
  await page.goto("/plan");
  await page.getByLabel("Search your plan").fill("merge");
  await page.getByRole("button", { name: "Edit Merge Intervals" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("This problem has a board. Clear the board first, then delete it.")).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { canvas, personWithPlan, status } from "./boardPerson";
import { draw } from "./drawing";

test.describe.configure({ mode: "serial" });

type Person = Awaited<ReturnType<typeof personWithPlan>>;
let laptop: Person["laptop"];
let page: Person["page"];
let id: Person["id"];
let count: Person["count"];

test.beforeAll(async ({ browser }) => { ({ laptop, page, id, count } = await personWithPlan(browser, "ravi")); });
test.afterAll(() => laptop.close());

test("two open tabs lead to a question", async () => {
  await page.goto(`/board/${id}`);
  const other = await laptop.newPage();
  await other.goto(`/board/${id}`);
  await expect(canvas(other)).toBeVisible();
  await draw(page);
  await expect.poll(count).toBe(1);
  await draw(other);
  const ask = other.getByRole("alertdialog");
  await expect(ask).toContainText("This board was changed on another device.");
  await other.screenshot({ path: "test-results/shots/board-question.png" });
  await ask.getByRole("button", { name: "Load the other one" }).click();
  await expect(ask).toHaveCount(0);
  await expect(status(other, "Saved")).toBeVisible();
  expect(await count()).toBe(1);
  await draw(other);
  await draw(other);
  await expect.poll(count).toBe(3);
  // This tab still has the one from before, plus one.
  await draw(page);
  await page.getByRole("button", { name: "Keep mine" }).click();
  await expect.poll(count).toBe(2);
  await other.close();
});

test("coming back to an open board shows what another device drew", async () => {
  const other = await laptop.newPage();
  await other.goto(`/board/${id}`);
  await draw(other);
  await expect.poll(count).toBe(3);
  await other.close();
  const newer = page.waitForResponse((r) => r.url().includes(`/api/board/${id}?have=`));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  expect((await newer).status()).toBe(200);
  await draw(page);
  await expect.poll(count).toBe(4);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("a save whose answer is lost is not taken for another device", async () => {
  const before = await count();
  let lost = false;
  await page.route(`**/api/board/${id}`, async (r) => {
    if (lost || r.request().method() !== "PUT") return r.continue();
    lost = true;
    await r.fetch();
    await r.abort();
  });
  await draw(page);
  await expect(status(page, "Not saved")).toBeVisible();
  await expect(status(page, "Saved")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await count()).toBe(before + 1);
  await page.unroute(`**/api/board/${id}`);
});

test("unsaved changes survive leaving the board and coming back", async () => {
  const before = await count();
  const offline = () => page.route(`**/api/board/${id}`, (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
  const online = () => page.unroute(`**/api/board/${id}`);
  // Moves within the site, so the page is never loaded afresh.
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(canvas(page)).toBeVisible();
  await offline();
  await draw(page);
  await expect(status(page, "Not saved")).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(canvas(page)).toBeVisible();
  await expect(status(page, "Not saved")).toBeVisible();
  await online();
  await expect.poll(count, { timeout: 20_000 }).toBe(before + 1);
  await expect(status(page, "Saved")).toBeVisible();

  await offline();
  await draw(page);
  await expect(status(page, "Not saved")).toBeVisible();
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("link", { name: "Back" }).click();
  await expect(canvas(page)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await online();
  await page.goBack();
  await expect(status(page, "Saved")).toBeVisible();
  expect(await count()).toBe(before + 1);
});

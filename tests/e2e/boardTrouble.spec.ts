import { expect, test, type Page } from "@playwright/test";
import { canvas, personWithPlan, status } from "./boardPerson";
import { sql } from "./db";
import { draw, pasteImage, pictureShown } from "./drawing";

// What a board does when something goes wrong. Each test has its own person, so one failure does not hide another.

const comeBack = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("coming back while the canvas is still loading shows the newer board", async ({ browser }) => {
  const { laptop, page, id, count } = await personWithPlan(browser, "stale");
  await page.goto(`/board/${id}`);
  await draw(page);
  await expect.poll(count).toBe(1);

  const phone = await laptop.newPage();
  let letGo = () => {};
  const gate = new Promise<void>((done) => { letGo = done; });
  let boardHere = false, held = 0;
  phone.on("response", (r) => { if (r.url().endsWith(`/api/board/${id}`)) boardHere = true; });
  // Scripts asked for after the board has arrived are the canvas.
  await phone.route("**/_next/static/chunks/**", async (r) => {
    if (boardHere) { held++; await gate; }
    await r.continue();
  });
  await phone.goto(`/board/${id}`);
  await expect.poll(() => held).toBeGreaterThan(0);
  await draw(page);
  await draw(page);
  await expect.poll(count).toBe(3);
  const newer = phone.waitForResponse((r) => r.url().includes("?have="));
  await comeBack(phone);
  expect((await newer).status()).toBe(200);
  await phone.waitForTimeout(300);
  letGo();
  await draw(phone);
  await expect(status(phone, "Saved")).toBeVisible();
  await expect.poll(count).toBe(4);
  await laptop.close();
});

test("a text box left empty is not saved", async ({ browser }) => {
  const { laptop, page, id, stored } = await personWithPlan(browser, "emma");
  await page.goto("/");
  await page.getByRole("link", { name: "Board for Merge Intervals" }).click();
  await expect(canvas(page)).toBeVisible();
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const editor = page.locator("textarea.excalidraw-wysiwyg");
  await expect(editor).toBeVisible();
  await page.waitForTimeout(2000);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForTimeout(500);
  expect(await sql(`select 1 from boards where problem_id = ${id}`)).toEqual([]);

  await page.goForward();
  await expect(canvas(page)).toBeVisible();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await editor.fill("Sort by start");
  await expect.poll(async () => (await stored()).elements.map((e) => e.type)).toEqual(["text"]);
  await laptop.close();
});

test("an image that did not load is asked for again", async ({ browser }) => {
  const { laptop, page, id, count } = await personWithPlan(browser, "iris");
  await page.goto(`/board/${id}`);
  await pasteImage(page);
  await expect.poll(count).toBe(1);
  const message = page.getByText("An image on this board did not load.");
  const images = `**/api/board/${id}/images/*`;
  for (const again of [() => comeBack(page), () => page.getByRole("button", { name: "Try again" }).click()]) {
    await page.route(images, (r) => r.abort());
    await page.reload();
    await expect(message).toBeVisible();
    expect(await pictureShown(page)).toBe(false);
    await page.unroute(images);
    await again();
    await expect(message).toHaveCount(0);
    await expect.poll(() => pictureShown(page)).toBe(true);
  }
  await laptop.close();
});

test("changes made while logged in as someone else are saved once the right person is back", async ({ browser }) => {
  const { laptop, page, id, count } = await personWithPlan(browser, "omar");
  await page.goto(`/board/${id}`);
  await expect(canvas(page)).toBeVisible();
  // The server answers 404 for an item of another person.
  await page.route(`**/api/board/${id}*`, (r) => r.fulfill({ status: 404 }));
  await draw(page);
  await expect(page.getByText("This item was deleted, or you are logged in with another account.")).toBeVisible();
  await draw(page);
  await page.unroute(`**/api/board/${id}*`);
  await comeBack(page);
  await expect(status(page, "Saved")).toBeVisible();
  expect(await count()).toBe(2);
  await laptop.close();
});

test("a board can be opened when no sheet is left", async ({ browser }) => {
  const { laptop, page, id, count } = await personWithPlan(browser, "nora");
  await page.goto(`/board/${id}`);
  await draw(page);
  await expect.poll(count).toBe(1);
  await page.goto("/plan");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete sheet" }).click();
  await expect(page.getByRole("button", { name: "Delete sheet" })).toHaveCount(0);
  await page.getByText("Earlier", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit Merge Intervals" })).toHaveCount(0);
  await page.getByRole("link", { name: "Board for Merge Intervals, has notes" }).click();
  await expect(canvas(page)).toBeVisible();
  await laptop.close();
});

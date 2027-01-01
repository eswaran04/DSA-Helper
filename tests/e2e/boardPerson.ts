import { expect, type Browser, type Page } from "@playwright/test";
import { sql } from "./db";
import { logIn } from "./logIn";

interface Stored { version: string | null; elements: { type: string }[] }

/** A new person with two items, logged in, and what the server holds for the first item's board. */
export async function personWithPlan(browser: Browser, name: string) {
  const email = `${name}@example.com`;
  // Added as a member from before, because accounts.spec.ts opens and closes sign-ups at the same time.
  const [{ id: user }] = await sql(`insert into users (google_sub, email, name, created_at) values ('sub-${email}', '${email}', '${name}', now()) returning id`);
  await sql(`insert into settings (user_id, start_date) values (${user}, '2026-01-01')`);
  const laptop = await browser.newContext();
  const page = await laptop.newPage();
  await logIn(page, email);
  await page.goto("/plan");
  await page.getByLabel("Your list").fill("Day,Problem,Link\n1,Merge Intervals,https://example.com/practice/merge\n1,Two Sum,https://example.com/practice/two-sum");
  await page.getByRole("button", { name: "Check the list" }).click();
  await page.getByRole("button", { name: "Import 2 items" }).click();
  await expect(page.getByText("0 of 2 items done")).toBeVisible();
  const [{ id }] = await sql(`select id from problems where user_id = ${user} and title = 'Merge Intervals'`);
  // By the same route the page uses.
  const stored = async (): Promise<Stored> => (await laptop.request.get(`/api/board/${id}`)).json();
  return { laptop, page, id: id as number, stored, count: async () => (await stored()).elements.length };
}

export const canvas = (p: Page) => p.locator(".excalidraw canvas.interactive");
export const status = (p: Page, text: string) => p.getByText(text, { exact: true });

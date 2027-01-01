import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { studyDate } from "../../src/lib/game/studyDay";
import { sql } from "./db";
import { logIn } from "./logIn";

test.describe.configure({ mode: "serial" });

const LIST = `Day,Problem,Link,Topic,Difficulty
1,Two Sum,https://leetcode.com/problems/two-sum,Arrays,Easy
1,Valid Anagram,https://leetcode.com/problems/valid-anagram,Strings,Easy
soon,Broken row,,,
2,3Sum,https://leetcode.com/problems/3sum,Arrays,Medium`;

let laptop: BrowserContext;
let page: Page;

/** Moves all saved work into the past, as if days had gone by. */
async function daysPass(n: number) {
  await sql(`update attempts set study_date = study_date - ${n} where user_id = 1`);
  await sql(`update sessions set study_date = study_date - ${n}, started_at = started_at - interval '${n} days' where user_id = 1`);
}
const card = (p: Page, title: string) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: title }) });
async function logResult(p: Page, title: string, outcome: string, confidence: number) {
  const c = card(p, title);
  await c.getByRole("button", { name: "Log result" }).click();
  await c.getByText(outcome).click();
  await c.getByText(String(confidence), { exact: true }).click();
  await c.getByRole("button", { name: "Save result" }).click();
  await expect(c.getByText("Done", { exact: true })).toBeVisible();
}
/** What the iPhone app would be told, using this browser's login. */
async function phoneStatus() {
  const token = (await laptop.cookies()).find((c) => c.name === "tracker_session")!.value;
  return (await laptop.request.get("/api/status", { headers: { authorization: `Bearer ${token}` } })).json();
}
const stat = (p: Page, label: string) => p.locator("dl > div").filter({ hasText: label }).locator("dd");

test.beforeAll(async ({ browser }) => {
  laptop = await browser.newContext();
  page = await laptop.newPage();
});
test.afterAll(() => laptop.close());

test("log in and see the countdown", async () => {
  await logIn(page);
  // A date far ahead keeps this step the same whenever the tests run.
  await page.goto("/settings");
  await page.getByLabel("Start date").fill("2099-01-01");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("days to go")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
});

test("import a list", async () => {
  await page.goto("/plan");
  await page.getByLabel("Your list").fill(LIST);
  await expect(page.getByText("Row 4:")).toBeVisible();
  await page.getByRole("button", { name: "Check the list" }).click();
  await expect(page.getByText("3 new items")).toBeVisible();
  await expect(page.getByLabel("Sheet name")).toHaveValue("My plan");
  await page.getByRole("button", { name: "Import 3 items" }).click();
  await expect(page.getByText("0 of 3 items done")).toBeVisible();
});

test("start today, run the timer, log a stuck problem", async () => {
  await page.goto("/settings");
  await page.getByLabel("Start date").fill(studyDate());
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/");
  await expect(stat(page, "day streak")).toHaveText("0");
  expect(await phoneStatus()).toMatchObject({ state: "pending", blocked: true, problems: [{ title: "Two Sum", done: false }, { title: "Valid Anagram", done: false }] });
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(card(page, "Two Sum").getByText("Read it twice.")).toBeVisible();

  await logResult(page, "Two Sum", "Got stuck, read the solution", 2);
  await expect(page.getByText("+20 XP today")).toBeVisible();
  await expect(stat(page, "day streak")).toHaveText("1");
  await expect(card(page, "Valid Anagram").getByText("Read it twice.")).toBeVisible();
});

test("a phone sees the same session", async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 375, height: 740 } });
  const p = await phone.newPage();
  await logIn(p);
  await expect(p.getByRole("timer")).toBeVisible();
  await expect(card(p, "Two Sum").getByText("Done", { exact: true })).toBeVisible();
  await phone.close();
});

test("the stuck ladder follows the clock", async () => {
  await sql(`update sessions set focus_started_at = focus_started_at - interval '41 minutes' where user_id = 1`);
  await page.reload();
  await expect(card(page, "Valid Anagram").getByText("Read the solution now")).toBeVisible();
});

test("a forgotten timer asks for the real minutes", async () => {
  await sql(`update sessions set started_at = started_at - interval '2 hours' where user_id = 1`);
  await page.reload();
  await page.getByRole("button", { name: "Stop timer" }).click();
  await page.getByLabel(/How many minutes did you really study/).fill("45");
  await page.locator("form").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("progressbar", { name: "Minutes towards one hour" })).toHaveAttribute("aria-valuenow", "45");
  await expect(page.getByText("+65 XP today")).toBeVisible();
});

test("undo, then finish the set and keep going", async () => {
  await logResult(page, "Valid Anagram", "Solved it alone", 4);
  await expect(page.getByText("Day 1 is done")).toBeVisible();
  await card(page, "Valid Anagram").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Day 1 is done")).toHaveCount(0);
  await logResult(page, "Valid Anagram", "Solved it alone", 4);
  await expect(page.getByText("+130 XP today")).toBeVisible();
  await page.getByRole("link", { name: "Keep going" }).click();
  await expect(card(page, "3Sum")).toBeVisible();
});

test("the phone status follows the finished set", async () => {
  expect(await phoneStatus()).toMatchObject({ state: "done", blocked: false, studyDate: studyDate() });
});

test("the next day's work can be started while the timer runs", async () => {
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await sql(`update sessions set focus_problem_id = null, focus_started_at = null where ended_at is null and user_id = 1`);
  await page.reload();
  await card(page, "3Sum").getByRole("button", { name: "Work on this" }).click();
  await expect(card(page, "3Sum").getByText("Read it twice.")).toBeVisible();
  await page.getByRole("button", { name: "Stop timer" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
});

test("a timer left on overnight is settled before a new one starts", async () => {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await sql(`update sessions set study_date = study_date - 1, started_at = started_at - interval '1 day' where ended_at is null and user_id = 1`);
  await page.reload();
  await expect(page.getByText(/You left the timer running on/)).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await page.getByLabel(/How many minutes did you really study/).fill("0");
  await page.locator("form").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("timer")).toHaveText(/^00:0/);
  await page.getByRole("button", { name: "Stop timer" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
});

test("three days later the stuck problem returns and can be beaten", async () => {
  await daysPass(3);
  await page.goto("/");
  await expect(page.getByText("One to try again")).toBeVisible();
  await expect(page.getByText("Welcome back.")).toBeVisible();
  await expect(stat(page, "shown up")).toHaveText("1");
  await logResult(page, "Two Sum", "Solved it alone", 5);
  await expect(page.getByText("Today you did it without help.")).toBeVisible();
  // 20 for the attempt, 15 alone, 25 for the comeback, 30 for the first day back.
  await expect(page.getByText("+90 XP today")).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByText(/^Stuck .* without help/)).toBeVisible();
});

test("importing again keeps results", async () => {
  await page.goto("/plan");
  await page.getByRole("button", { name: "Import a list" }).click();
  await page.getByLabel("Your list").fill("Day\tProblem\n1\tTwo Sum\n2\tBrand New");
  await page.getByText("Update My plan").click();
  await page.getByRole("button", { name: "Check the list" }).click();
  await expect(page.getByText("1 untouched item will be removed:")).toBeVisible();
  await page.getByRole("button", { name: "Import 2 items" }).click();
  await expect(page.getByText("1 of 2 items done")).toBeVisible();
  // Finished, but no longer in the list.
  await expect(page.getByText("Earlier", { exact: true })).toBeVisible();
  const backup = await (await laptop.request.get("/api/export")).json();
  expect(backup.attempts).toHaveLength(3);
});

const SHEET = `Name,Url,Subject,Difficulty,Topics,Sprint,Day,Asha,Ravi
Threads and processes,https://example.com/learning/threads,operating-system,,,1,1,Completed,Yet to be taken
What an index does,https://example.com/learning/index,dbms,,,1,2,Yet to be taken,Yet to be taken
Merge Intervals,https://example.com/practice/merge,dsa,Core,Array | Sorting,2,3,Yet to be taken,Completed`;

test("a shared sheet starts where its owner left off", async () => {
  await page.goto("/plan");
  await page.getByRole("button", { name: "Import a list" }).click();
  await page.getByLabel("Your list").fill(SHEET);
  await expect(page.getByText("Which column shows your progress?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check the list" })).toBeDisabled();
  await page.getByRole("group", { name: "Which column shows your progress?" }).getByText("Asha", { exact: true }).click();
  await expect(page.getByText("1 already done.")).toBeVisible();
  await page.getByText("Update My plan").click();
  await page.getByRole("button", { name: "Check the list" }).click();
  await page.getByRole("button", { name: "Import 3 items" }).click();
  await expect(page.getByText("1 of 3 items done")).toBeVisible();

  await page.getByRole("button", { name: /^DSA/ }).click();
  await expect(page.getByRole("link", { name: "Merge Intervals", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "What an index does", exact: true })).toHaveCount(0);
  await page.getByLabel("Search your plan").fill("nothing like this");
  await expect(page.getByText("Nothing matches")).toBeVisible();
});

test("a lesson asks whether it was understood", async () => {
  await page.goto("/");
  await expect(page.getByText("Sprint 1, Day 2")).toBeVisible();
  await expect(card(page, "What an index does").getByRole("link", { name: "Open lesson" })).toBeVisible();
  await logResult(page, "What an index does", "Understood it", 4);
  await expect(page.getByText("Day 2 is done")).toBeVisible();
});

// The columns of a takeUforward export. The first item is also in "My plan", and already done there.
const SECOND = `plan,sprint,day,date,subject,sheet,name,url,status
new-year,1,1,2027-01-01,dbms,sql,What an index does,https://example.com/learning/index,not_started
new-year,1,1,2027-01-01,dsa,sorting,Bubble Sort,https://example.com/practice/bubble,not_started
new-year,1,2,2027-01-02,dsa,sorting,Merge Sorting,https://example.com/practice/merge-sort,not_started`;

test("a second sheet can be added and made active, and progress carries over", async () => {
  await page.goto("/plan");
  await page.getByRole("button", { name: "Import a list" }).click();
  await page.getByLabel("Or choose a CSV file").setInputFiles({ name: "new_yr.csv", mimeType: "text/csv", buffer: Buffer.from(SECOND) });
  await expect(page.getByLabel("Sheet name")).toHaveValue("new-year");
  await page.getByLabel("Sheet name").fill("New year");
  await page.getByRole("button", { name: "Check the list" }).click();
  await expect(page.getByText("2 new items")).toBeVisible();
  await expect(page.getByText("1 item you already have")).toBeVisible();
  await page.getByRole("button", { name: "Import 3 items" }).click();
  await expect(page.getByText("1 of 3 items done")).toBeVisible();
  await expect(page.getByRole("link", { name: /^New year/ })).toContainText("Active");

  await page.goto("/");
  await expect(page.getByText("New year, Sprint 1, Day 1")).toBeVisible();
  await expect(card(page, "Bubble Sort")).toBeVisible();
  // Today's set was finished before the switch, so the phone stays open.
  expect(await phoneStatus()).toMatchObject({ state: "done", blocked: false, problems: [{ title: "What an index does", done: true }, { title: "Bubble Sort", done: false }] });
});

test("a finished sheet points to the one with work left", async () => {
  const open = "from sheet_items i join sheets s on s.id = i.sheet_id where s.active and s.user_id = 1 and i.problem_id = p.id and i.user_id = p.user_id and not p.done_before";
  const ticked = await sql(`update problems p set done_before = true ${open} returning p.id`);
  await page.goto("/");
  await expect(page.getByText("You finished the whole plan")).toBeVisible();
  await expect(page.getByRole("link", { name: "Switch to another sheet" })).toHaveAttribute("href", "/plan");
  await sql(`update problems set done_before = false where id in (${ticked.map((r) => r.id).join()})`);
});

test("a long sheet name fits on a phone", async () => {
  await sql(`update sheets set name = repeat('x', 60) where active and user_id = 1`);
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ["/", "/plan"]) {
    await page.goto(path);
    const name = page.getByText("x".repeat(60)).first();
    await expect(name).toBeVisible();
    const box = (await name.boundingBox())!;
    expect(box.x + box.width, path).toBeLessThanOrEqual(375);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await sql(`update sheets set name = 'New year' where active and user_id = 1`);
});

test("sheets can be opened, switched, renamed and deleted", async () => {
  await page.goto("/plan");
  await page.getByRole("link", { name: /^My plan/ }).click();
  await expect(page.getByRole("link", { name: /^My plan/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("2 of 3 items done")).toBeVisible();
  // Only the active sheet has a current day.
  await expect(page.getByText("You are here")).toHaveCount(0);
  await page.getByLabel("Search your plan").fill("merge");
  await expect(page.getByRole("link", { name: "Merge Intervals", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Merge Sorting", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Sheet name").fill("Old plan");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("link", { name: /^Old plan/ })).toBeVisible();

  await page.getByRole("button", { name: "Make active" }).click();
  await expect(page.getByRole("link", { name: /^Old plan/ })).toContainText("Active");
  await expect(page.getByRole("button", { name: "Delete sheet" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText("Day 2 is done")).toBeVisible();

  await page.goto("/plan");
  await page.getByRole("link", { name: /^New year/ }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete sheet" }).click();
  await expect(page.getByRole("link", { name: /^New year/ })).toHaveCount(0);
  await expect(page).toHaveURL(/\/plan$/);
});

test("a link to a sheet that is gone opens the active one", async () => {
  for (const sheet of ["999999", "nonsense"]) {
    await page.goto(`/plan?sheet=${sheet}`);
    await expect(page.getByRole("link", { name: /^Old plan/ })).toHaveAttribute("aria-current", "page");
  }
});

for (const [name, width, scheme] of [["phone", 375, "light"], ["phone-dark", 375, "dark"], ["laptop", 1280, "light"]] as const) {
  test(`pages fit on a ${name}`, async ({ browser }) => {
    const errors: string[] = [];
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
    const p = await ctx.newPage();
    // Excalidraw still listens for "unload", which Chromium reports and then ignores.
    p.on("console", (m) => m.type() === "error" && !m.text().includes("unload is not allowed in this document") && errors.push(m.text()));
    p.on("pageerror", (e) => errors.push(e.message));
    await logIn(p);
    const [{ id: item }] = await sql("select id from problems where user_id = 1 and title = 'Merge Intervals'");
    for (const path of ["/", "/progress", "/plan", "/settings", `/board/${item}`]) {
      await p.goto(path);
      await p.waitForLoadState("networkidle");
      if (path.startsWith("/board/")) await expect(p.locator(".excalidraw canvas.interactive")).toBeVisible();
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
      await p.screenshot({ path: `test-results/shots/${name}${path === "/" ? "-today" : path.replace("/", "-").replace(/\/.*/, "")}.png`, fullPage: true });
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

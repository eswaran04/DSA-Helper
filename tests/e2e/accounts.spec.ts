import { expect, test, type Browser, type Page } from "@playwright/test";
import { logIn, throughGoogle } from "./logIn";

test.describe.configure({ mode: "serial" });

const fresh = async (browser: Browser) => (await browser.newContext()).newPage();
const signups = (p: Page) => p.getByRole("switch", { name: /Allow new sign-ups/ });

test("a new person is refused while sign-ups are closed", async ({ browser }) => {
  const p = await fresh(browser);
  await throughGoogle(p, "asha@example.com");
  await expect(p.getByText("New sign-ups are closed.")).toBeVisible();
  await p.goto("/plan");
  await expect(p).toHaveURL(/\/login/);
});

test("the owner opens sign-ups, and each person has their own plan", async ({ browser }) => {
  const owner = await fresh(browser);
  await logIn(owner);
  await owner.goto("/settings");
  const toggle = signups(owner);
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(owner.getByText("Anyone with the link and a Google account can join.")).toBeVisible();

  const asha = await fresh(browser);
  await logIn(asha, "asha@example.com");
  await asha.goto("/plan");
  await asha.getByLabel("Your list").fill("Day,Problem\n1,Only Asha has this");
  await asha.getByRole("button", { name: "Check the list" }).click();
  await asha.getByRole("button", { name: "Import 1 problem", exact: true }).click();
  await expect(asha.getByText(/^0 of 1 problems? done/)).toBeVisible();
  await asha.goto("/settings");
  await expect(asha.getByText("asha@example.com")).toBeVisible();
  await expect(asha.getByRole("heading", { name: "People" })).toHaveCount(0);

  await owner.goto("/plan");
  await expect(owner.getByText("Only Asha has this")).toHaveCount(0);
  expect(JSON.stringify(await (await owner.request.get("/api/export")).json())).not.toContain("Only Asha has this");
  expect(JSON.stringify(await (await asha.request.get("/api/export")).json())).toContain("Only Asha has this");
});

test("closing sign-ups stops someone already on Google's page, but not members", async ({ browser }) => {
  const late = await fresh(browser);
  await late.goto("/login");
  await late.getByRole("link", { name: "Continue with Google" }).click();
  await late.getByLabel("Email").fill("late@example.com");

  const owner = await fresh(browser);
  await logIn(owner);
  await owner.goto("/settings");
  await signups(owner).click();
  await expect(owner.getByText("Only people listed here can log in.")).toBeVisible();

  await late.getByRole("button", { name: "Continue" }).click();
  await expect(late.getByText("New sign-ups are closed.")).toBeVisible();
  await logIn(await fresh(browser), "asha@example.com");
});

test("blocking logs a person out at once, and unblocking keeps their plan", async ({ browser }) => {
  const asha = await fresh(browser);
  await logIn(asha, "asha@example.com");
  const owner = await fresh(browser);
  await logIn(owner);
  await owner.goto("/settings");
  owner.on("dialog", (d) => d.accept());
  await owner.getByRole("button", { name: "Block asha" }).click();
  await expect(owner.getByRole("button", { name: "Unblock asha" })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Block owner" })).toHaveCount(0);

  await asha.goto("/plan");
  await expect(asha).toHaveURL(/\/login/);
  await throughGoogle(asha, "asha@example.com");
  await expect(asha.getByText("This account has been blocked")).toBeVisible();

  await owner.getByRole("button", { name: "Unblock asha" }).click();
  await expect(owner.getByRole("button", { name: "Block asha" })).toBeVisible();
  await logIn(asha, "asha@example.com");
  await asha.goto("/plan");
  await expect(asha.getByText(/^0 of 1 problems? done/)).toBeVisible();
});

test("logging out ends the login on the server too", async ({ browser }) => {
  const p = await fresh(browser);
  await logIn(p);
  const cookies = await p.context().cookies();
  await p.goto("/settings");
  await p.getByRole("button", { name: "Log out" }).click();
  await expect(p.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  await p.context().addCookies(cookies);
  await p.goto("/plan");
  await expect(p).toHaveURL(/\/login/);
});

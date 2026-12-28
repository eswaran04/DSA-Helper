import { expect, test, type Browser } from "@playwright/test";
import { logIn, throughGoogle } from "./logIn";

const fresh = async (browser: Browser) => (await browser.newContext()).newPage();

test("logins that do not check out are refused", async ({ browser, request }) => {
  const p = await fresh(browser);
  await throughGoogle(p, "owner@example.com", "unverified");
  await expect(p.getByText("Google has not verified this email")).toBeVisible();
  for (const trick of ["wrong nonce", "wrong key"] as const) {
    await throughGoogle(p, "owner@example.com", trick);
    await expect(p.getByText("Google login did not finish.")).toBeVisible();
  }
  await p.getByRole("link", { name: "Continue with Google" }).click();
  await p.getByRole("button", { name: "Cancel" }).click();
  await expect(p.getByText("Google login was cancelled.")).toBeVisible();

  // Someone else's link, opened in a browser that never started a login.
  const r = await request.get("/api/auth/google/callback?code=x&state=y", { maxRedirects: 0 });
  expect(r.headers().location).toMatch(/\/login\?problem=failed$/);
});

test("a changed state and a reused answer are refused", async ({ browser }) => {
  const p = await fresh(browser);
  let used = "";
  p.on("request", (r) => { if (r.url().includes("/callback?")) used = r.url(); });
  await p.goto("/login");
  await p.getByRole("link", { name: "Continue with Google" }).click();
  await p.getByLabel("Email").fill("owner@example.com");
  await p.locator("input[name=state]").evaluate((el: HTMLInputElement) => { el.value = "changed"; });
  await p.getByRole("button", { name: "Continue" }).click();
  await expect(p.getByText("Google login did not finish.")).toBeVisible();

  await logIn(p);
  await p.context().clearCookies({ name: "tracker_session" });
  await p.goto(used);
  await expect(p.getByText("Google login did not finish.")).toBeVisible();
});

test("another address of the site sends people to the main one first", async ({ request }) => {
  const r = await request.get("http://127.0.0.1:3123/api/auth/google", { maxRedirects: 0 });
  expect(r.headers().location).toBe("http://localhost:3123/api/auth/google");
  expect(r.headers()["set-cookie"]).toBeUndefined();
  const app = `?app=${"a".repeat(43)}`;
  const fromApp = await request.get(`http://127.0.0.1:3123/api/auth/google${app}`, { maxRedirects: 0 });
  expect(fromApp.headers().location).toBe(`http://localhost:3123/api/auth/google${app}`);
});

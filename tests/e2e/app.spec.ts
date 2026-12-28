import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { OWNER } from "./logIn";

/** Plays the iPhone app: opens the login page and catches the address it is sent back to. */
async function appLogin(browser: Browser, button: "Continue" | "Cancel") {
  const verifier = randomBytes(32).toString("base64url");
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/api/auth/google?app=${createHash("sha256").update(verifier).digest("base64url")}`);
  await page.getByLabel("Email").fill(OWNER);
  const answer = page.waitForResponse((r) => r.url().includes("/api/auth/google/callback"));
  await page.getByRole("button", { name: button }).click();
  const back = new URL((await answer).headers().location);
  return { verifier, back, context };
}
const session = async (c: BrowserContext) => (await c.cookies()).find((k) => k.name === "tracker_session");

test("the iPhone app logs in, reads the status and logs out", async ({ browser, request }) => {
  const { verifier, back, context } = await appLogin(browser, "Continue");
  expect(back.protocol + "//" + back.host).toBe("dsareminder://login");
  // The browser that carried the login is not logged in itself.
  expect(await session(context)).toBeUndefined();
  await context.close();

  const code = back.searchParams.get("code");
  const swap = (data: unknown) => request.post("/api/auth/app", { data });
  expect((await swap({ code, verifier: "w".repeat(43) })).status()).toBe(400);
  expect((await swap({ code })).status()).toBe(400);
  expect((await request.post("/api/auth/app", { data: "{", headers: { "content-type": "application/json" } })).status()).toBe(400);
  const swapped = await swap({ code, verifier });
  expect(swapped.status()).toBe(200);
  expect(swapped.headers()["cache-control"]).toBe("no-store");

  const headers = { authorization: `Bearer ${(await swapped.json()).token}` };
  const status = await request.get("/api/status", { headers });
  expect(status.status()).toBe(200);
  expect(status.headers()["cache-control"]).toBe("no-store");
  expect((await request.delete("/api/auth/app", { headers })).status()).toBe(204);
  expect((await request.get("/api/status", { headers })).status()).toBe(401);
});

test("a cancelled login tells the app why", async ({ browser }) => {
  const { back, context } = await appLogin(browser, "Cancel");
  expect(back.href).toBe("dsareminder://login?problem=cancelled");
  await context.close();
});

test("a malformed app login is refused before Google", async ({ request }) => {
  const r = await request.get("/api/auth/google?app=short", { maxRedirects: 0 });
  expect(r.status()).toBe(400);
});

import { expect, test } from "@playwright/test";

test("nothing is open without logging in", async ({ request }) => {
  expect((await request.get("/api/export")).status()).toBe(401);
  expect((await request.get("/api/board/1")).status()).toBe(401);
  expect((await request.get("/api/board/1/images/x")).status()).toBe(401);
  for (const path of ["/", "/plan", "/progress", "/settings", "/board/1"]) {
    const r = await request.get(path);
    expect(r.url()).toContain("/login");
  }
  expect((await request.get("/api/cron/risk")).status()).toBe(401);
  expect((await request.get("/api/cron/risk", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  expect((await request.get("/manifest.webmanifest")).status()).toBe(200);
  expect((await request.get("/sw.js")).status()).toBe(200);
});

test("the scheduled push route answers with the secret", async ({ request }) => {
  const headers = { authorization: `Bearer ${"c".repeat(40)}` };
  expect((await request.get("/api/cron/afternoon", { headers })).status()).toBe(200);
  expect((await request.get("/api/cron/nonsense", { headers })).status()).toBe(404);
});

test("the phone status route needs a login", async ({ request }) => {
  expect((await request.get("/api/status")).status()).toBe(401);
  expect((await request.get("/api/status", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
});

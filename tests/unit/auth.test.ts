import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { readAuthConfig } from "@/lib/auth/config";
import { seal, unseal } from "@/lib/auth/signed";

const secret = "s".repeat(40);
const good = { SESSION_SECRET: secret, GOOGLE_CLIENT_ID: "a.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "g".repeat(20), OWNER_EMAIL: "me@example.com" };

describe("the cookie carried to Google and back", () => {
  it("returns what was sealed until it expires", () => {
    const s = seal({ state: "x" }, secret, 1000);
    expect(unseal(s, secret, 999)).toEqual({ state: "x" });
    expect(unseal(s, secret, 1000)).toBeNull();
  });
  it("refuses anything changed, missing or signed with another secret", () => {
    const [body, mac] = seal({ state: "x" }, secret, 1000).split(".");
    const forged = Buffer.from(JSON.stringify({ value: { state: "y" }, expiresAt: 9e15 })).toString("base64url");
    for (const bad of [undefined, "", "a", `${forged}.${mac}`, `${body}.`, `${body}.${mac}.x`, seal({ state: "x" }, "t".repeat(40), 1000)]) {
      expect(unseal(bad, secret, 0)).toBeNull();
    }
  });
});

describe("login settings", () => {
  it("defaults to localhost only on this computer", () => {
    expect(readAuthConfig(good).appUrl).toBe("http://localhost:3000");
    expect(() => readAuthConfig({ ...good, VERCEL: "1" })).toThrow("APP_URL");
  });
  it("never uses a stand-in for Google on Vercel or on another host", () => {
    expect(readAuthConfig({ ...good, TEST_OIDC_ISSUER: "http://localhost:3124" }).issuer).toBe("http://localhost:3124");
    expect(() => readAuthConfig({ ...good, VERCEL: "1", APP_URL: "https://x.app", TEST_OIDC_ISSUER: "http://localhost:3124" })).toThrow("TEST_OIDC_ISSUER");
    expect(() => readAuthConfig({ ...good, TEST_OIDC_ISSUER: "https://evil.example" })).toThrow("TEST_OIDC_ISSUER");
  });
});

describe("the build's settings check", () => {
  const all = { ...good, APP_URL: "https://x.vercel.app", CRON_SECRET: secret, VAPID_PUBLIC_KEY: "k", VAPID_PRIVATE_KEY: "k", DATABASE_URL: "d" };
  const check = (env: Record<string, string>) => {
    const r = spawnSync(process.execPath, ["scripts/check-settings.mjs"], { env: { ...env, NODE_ENV: "production" }, encoding: "utf8" });
    return { code: r.status, text: r.stderr };
  };
  it("passes good settings and names each bad one", () => {
    expect(check(all).code).toBe(0);
    const bad = check({ ...all, APP_URL: "https://x.vercel.app/", GOOGLE_CLIENT_ID: "nope", OWNER_EMAIL: "", TEST_OIDC_ISSUER: "http://localhost:1" });
    expect(bad.code).toBe(1);
    for (const name of ["APP_URL", "GOOGLE_CLIENT_ID", "OWNER_EMAIL", "TEST_OIDC_ISSUER"]) expect(bad.text).toContain(name);
    expect(bad.text).not.toContain("nope");
  });
});

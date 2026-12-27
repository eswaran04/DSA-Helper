import { describe, expect, it } from "vitest";
import { makeToken, samePassphrase, verifyToken } from "@/lib/token";

const env = { secret: "s".repeat(32), passphrase: "correct horse battery" };
const now = Date.UTC(2027, 0, 1);

describe("login token", () => {
  it("accepts its own token until it expires", () => {
    const t = makeToken(env, now);
    expect(verifyToken(t, env, now + 1000)).toBe(true);
    expect(verifyToken(t, env, now + 400 * 86_400_000)).toBe(false);
  });
  it("rejects a changed, foreign or missing token", () => {
    const t = makeToken(env, now);
    const [exp, sig] = t.split(".");
    expect(verifyToken(`${Number(exp) + 1}.${sig}`, env, now)).toBe(false);
    expect(verifyToken(t, { ...env, secret: "x".repeat(32) }, now)).toBe(false);
    for (const bad of [undefined, "", "abc", "1.2.3", `${exp}.`]) expect(verifyToken(bad, env, now)).toBe(false);
  });
  it("logs everyone out when the passphrase changes", () => {
    expect(verifyToken(makeToken(env, now), { ...env, passphrase: "new one" }, now)).toBe(false);
  });
  it("compares passphrases exactly", () => {
    expect(samePassphrase("correct horse battery", env.passphrase)).toBe(true);
    expect(samePassphrase("correct horse", env.passphrase)).toBe(false);
  });
});

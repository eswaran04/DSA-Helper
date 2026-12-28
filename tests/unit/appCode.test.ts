import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { APP_CODE_SECONDS, isChallenge, makeAppCode, readAppCode } from "@/lib/auth/appCode";
import { seal } from "@/lib/auth/signed";

const secret = "s".repeat(40);
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");

describe("the code handed to the iPhone app", () => {
  it("names the person only to the app that started the login", () => {
    const code = makeAppCode(7, challenge, secret, 0);
    expect(readAppCode(code, verifier, secret, 1)).toBe(7);
    expect(readAppCode(code, "w".repeat(43), secret, 1)).toBeNull();
  });
  it("stops working after a minute", () => {
    const code = makeAppCode(7, challenge, secret, 0);
    expect(readAppCode(code, verifier, secret, APP_CODE_SECONDS * 1000 - 1)).toBe(7);
    expect(readAppCode(code, verifier, secret, APP_CODE_SECONDS * 1000)).toBeNull();
  });
  it("refuses something the site signed for another purpose", () => {
    expect(readAppCode(seal({ userId: 7, challenge }, secret, 1000), verifier, secret, 0)).toBeNull();
    expect(readAppCode("junk", verifier, secret, 0)).toBeNull();
  });
  it("accepts only a real challenge at the start", () => {
    expect(isChallenge(challenge)).toBe(true);
    for (const bad of ["", "short", `${challenge}x`, "!".repeat(43)]) expect(isChallenge(bad)).toBe(false);
  });
});

import { createHash } from "node:crypto";
import { seal, unseal } from "./signed";

/** Where the iPhone app waits for the end of a login. */
export const APP_RETURN = "dsareminder://login";
export const APP_CODE_SECONDS = 60;

interface AppCode {
  userId: number;
  challenge: string;
}

/** A key of its own, so nothing else the site signs can pass as a code. */
const keyFor = (secret: string) => `${secret}:app-code`;

/** A SHA-256 hash in base64url. The app keeps the text it was made from. */
export const isChallenge = (text: string) => /^[\w-]{43}$/.test(text);

/**
 * A short-lived code for the app to swap for a login. Another app could catch
 * the address it travels in, so it is useless without the app's own verifier.
 */
export const makeAppCode = (userId: number, challenge: string, secret: string, now: number) =>
  seal({ userId, challenge } satisfies AppCode, keyFor(secret), now + APP_CODE_SECONDS * 1000);

export function readAppCode(code: string, verifier: string, secret: string, now: number): number | null {
  const found = unseal<AppCode>(code, keyFor(secret), now);
  if (!found) return null;
  return createHash("sha256").update(verifier).digest("base64url") === found.challenge ? found.userId : null;
}

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const TOKEN_DAYS = 180;

export interface TokenEnv {
  secret: string;
  passphrase: string;
}

// The passphrase is part of the key, so changing it ends every login.
const sign = (exp: string, env: TokenEnv) =>
  createHmac("sha256", `${env.secret}\n${env.passphrase}`).update(exp).digest("base64url");

const digest = (s: string) => createHash("sha256").update(s).digest();

export function samePassphrase(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

export function makeToken(env: TokenEnv, now = Date.now()): string {
  const exp = String(now + TOKEN_DAYS * 86_400_000);
  return `${exp}.${sign(exp, env)}`;
}

export function verifyToken(token: string | undefined, env: TokenEnv, now = Date.now()): boolean {
  const parts = token?.split(".") ?? [];
  if (parts.length !== 2) return false;
  const [exp, sig] = parts;
  if (!/^\d+$/.test(exp) || Number(exp) <= now) return false;
  return timingSafeEqual(digest(sig), digest(sign(exp, env)));
}

import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest();

/** Packs a value so the browser can carry it but not change it. */
export function seal(value: unknown, secret: string, expiresAt: number): string {
  const body = Buffer.from(JSON.stringify({ value, expiresAt })).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

/** Returns the value, or null when it was changed, has expired or is missing. */
export function unseal<T>(sealed: string | undefined, secret: string, now: number): T | null {
  const [body, mac, extra] = sealed?.split(".") ?? [];
  if (!body || !mac || extra !== undefined) return null;
  const given = Buffer.from(mac, "base64url");
  const expected = sign(body, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const { value, expiresAt } = JSON.parse(Buffer.from(body, "base64url").toString()) as { value: T; expiresAt: number };
  return expiresAt > now ? value : null;
}

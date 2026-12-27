import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { makeToken, TOKEN_DAYS, verifyToken, type TokenEnv } from "./token";

const COOKIE = "tracker_login";

export function loginEnv(): TokenEnv {
  const passphrase = process.env.APP_PASSPHRASE;
  const secret = process.env.SESSION_SECRET;
  if (!passphrase || passphrase.length < 8) throw new Error("APP_PASSPHRASE must be set to at least 8 characters.");
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  return { passphrase, secret };
}

export async function isLoggedIn(): Promise<boolean> {
  const token = (await cookies()).get(COOKIE)?.value;
  return verifyToken(token, loginEnv());
}

/** Every page and action calls this before touching data. */
export async function requireLogin(): Promise<void> {
  if (!(await isLoggedIn())) redirect("/login");
}

export async function setLogin() {
  (await cookies()).set(COOKIE, makeToken(loginEnv()), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: TOKEN_DAYS * 86_400,
  });
}

export async function clearLogin() {
  (await cookies()).delete(COOKIE);
}

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { endLogin, findLogin, type User } from "@/db/accounts";

export const LOGIN_COOKIE = "tracker_session";

/** The person making this request, or null. Looked up once per request. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(LOGIN_COOKIE)?.value;
  return token ? findLogin(await getDb(), token) : null;
});

/** Every page and action calls this before touching data. */
export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect("/login");
}

export async function requireOwner(): Promise<User> {
  const user = await requireUser();
  if (!user.isOwner) throw new Error("Only the owner can do this.");
  return user;
}

export async function clearLogin() {
  const jar = await cookies();
  const token = jar.get(LOGIN_COOKIE)?.value;
  if (token) await endLogin(await getDb(), token);
  jar.delete(LOGIN_COOKIE);
}

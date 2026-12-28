import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { admit, createLogin, LOGIN_DAYS } from "@/db/accounts";
import { LOGIN_COOKIE } from "@/lib/auth";
import { APP_RETURN, makeAppCode } from "@/lib/auth/appCode";
import { readAuthConfig } from "@/lib/auth/config";
import { finishLogin, type Trip } from "@/lib/auth/google";
import { unseal } from "@/lib/auth/signed";
import { TRIP_COOKIE, type Problem } from "@/lib/auth/trip";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const config = readAuthConfig();
  const { search, searchParams } = new URL(request.url);
  const trip = unseal<Trip>((await cookies()).get(TRIP_COOKIE)?.value, config.secret, Date.now());
  const go = (address: string) => {
    const response = NextResponse.redirect(address);
    // Used once, whatever the outcome.
    response.cookies.set(TRIP_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return response;
  };
  const refuse = (problem: Problem) => go(`${trip?.app ? APP_RETURN : `${config.appUrl}/login`}?problem=${problem}`);

  if (!trip) return refuse("failed");
  if (searchParams.get("error") === "access_denied") return refuse("cancelled");

  try {
    const who = await finishLogin(config, search, trip);
    const db = await getDb();
    const result = await admit(db, who, config.ownerEmail);
    if (result.status !== "in") return refuse(result.status);
    // The app gets a login of its own. This browser only carried the request.
    if (trip.app) return go(`${APP_RETURN}?code=${makeAppCode(result.userId, trip.app, config.secret, Date.now())}`);
    const response = go(`${config.appUrl}/`);
    response.cookies.set(LOGIN_COOKIE, await createLogin(db, result.userId), {
      httpOnly: true, sameSite: "lax", secure: config.appUrl.startsWith("https:"), path: "/", maxAge: LOGIN_DAYS * 86_400,
    });
    return response;
  } catch (e) {
    console.error("Google login failed", (e as { code?: string }).code ?? "", (e as Error).message);
    return refuse("failed");
  }
}

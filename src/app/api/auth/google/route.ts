import { NextResponse } from "next/server";
import { isChallenge } from "@/lib/auth/appCode";
import { readAuthConfig } from "@/lib/auth/config";
import { startLogin } from "@/lib/auth/google";
import { seal } from "@/lib/auth/signed";
import { TRIP_COOKIE, TRIP_SECONDS } from "@/lib/auth/trip";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const config = readAuthConfig();
  const { search, searchParams } = new URL(request.url);
  const app = searchParams.get("app");
  if (app !== null && !isChallenge(app)) return new Response("Bad request", { status: 400 });
  // Google returns to APP_URL, and the cookie has to be set on that same address.
  if (request.headers.get("host") !== new URL(config.appUrl).host) {
    return NextResponse.redirect(`${config.appUrl}/api/auth/google${app === null ? "" : search}`);
  }
  try {
    const { url, trip } = await startLogin(config);
    const response = NextResponse.redirect(url);
    response.cookies.set(TRIP_COOKIE, seal(app === null ? trip : { ...trip, app }, config.secret, Date.now() + TRIP_SECONDS * 1000), {
      httpOnly: true, sameSite: "lax", secure: config.appUrl.startsWith("https:"), path: "/api/auth/google", maxAge: TRIP_SECONDS,
    });
    return response;
  } catch (e) {
    console.error("Could not start Google login", (e as Error).message);
    return NextResponse.redirect(`${config.appUrl}/login?problem=failed`);
  }
}

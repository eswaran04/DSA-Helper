import { NextResponse } from "next/server";
import { readAuthConfig } from "@/lib/auth/config";
import { startLogin } from "@/lib/auth/google";
import { seal } from "@/lib/auth/signed";
import { TRIP_COOKIE, TRIP_SECONDS } from "@/lib/auth/trip";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const config = readAuthConfig();
  // Google returns to APP_URL, and the cookie has to be set on that same address.
  if (request.headers.get("host") !== new URL(config.appUrl).host) {
    return NextResponse.redirect(`${config.appUrl}/api/auth/google`);
  }
  try {
    const { url, trip } = await startLogin(config);
    const response = NextResponse.redirect(url);
    response.cookies.set(TRIP_COOKIE, seal(trip, config.secret, Date.now() + TRIP_SECONDS * 1000), {
      httpOnly: true, sameSite: "lax", secure: config.appUrl.startsWith("https:"), path: "/api/auth/google", maxAge: TRIP_SECONDS,
    });
    return response;
  } catch (e) {
    console.error("Could not start Google login", (e as Error).message);
    return NextResponse.redirect(`${config.appUrl}/login?problem=failed`);
  }
}

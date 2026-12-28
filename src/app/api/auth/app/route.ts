import { z } from "zod";
import { getDb } from "@/db";
import { createLogin, endLogin } from "@/db/accounts";
import { readAppCode } from "@/lib/auth/appCode";
import { bearerToken } from "@/lib/auth/bearer";
import { readAuthConfig } from "@/lib/auth/config";

const headers = { "cache-control": "no-store" };
const Swap = z.object({ code: z.string().max(1000), verifier: z.string().min(43).max(128) });

/** Swaps the code from a finished Google login for a login the app can keep. */
export async function POST(request: Request) {
  const body = Swap.safeParse(await request.json().catch(() => null));
  const userId = body.success ? readAppCode(body.data.code, body.data.verifier, readAuthConfig().secret, Date.now()) : null;
  if (userId === null) return new Response("Bad request", { status: 400, headers });
  return Response.json({ token: await createLogin(await getDb(), userId) }, { headers });
}

/** Logs the app out. */
export async function DELETE(request: Request) {
  const token = bearerToken(request);
  if (token) await endLogin(await getDb(), token);
  return new Response(null, { status: 204, headers });
}

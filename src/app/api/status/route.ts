import { getDb } from "@/db";
import { findLogin } from "@/db/accounts";
import { loadAll } from "@/db/store";
import { bearerToken } from "@/lib/auth/bearer";
import { phoneStatus } from "@/lib/phoneStatus";

/** Tells the iPhone app whether today's set is done. */
export async function GET(request: Request) {
  const headers = { "cache-control": "no-store" };
  const token = bearerToken(request);
  const db = await getDb();
  const user = token ? await findLogin(db, token) : null;
  if (!user) return new Response("Unauthorized", { status: 401, headers });
  return Response.json(phoneStatus(await loadAll(db, user.id), new Date()), { headers });
}

import { getDb } from "@/db";
import { currentUser } from "@/lib/auth";
import { itemId } from "@/lib/board/check";

const headers = { "cache-control": "no-store" };
export const refuse = (status: number, text: string) => new Response(text, { status, headers });
export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers });
export const nothing = () => new Response(null, { status: 204, headers });
export const notFound = () => refuse(404, "Not found");

/** Who is asking, and about which item. The queries check that the item is theirs. */
export async function enter(params: Promise<{ problem: string }>) {
  const user = await currentUser();
  if (!user) return refuse(401, "Unauthorized");
  const problem = itemId((await params).problem);
  return problem === null ? notFound() : { db: await getDb(), user: user.id, problem };
}

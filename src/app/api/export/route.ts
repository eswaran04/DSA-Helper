import { getDb } from "@/db";
import { exportAll } from "@/db/store";
import { isLoggedIn } from "@/lib/auth";
import { studyDate } from "@/lib/game/studyDay";

export async function GET() {
  if (!(await isLoggedIn())) return new Response("Unauthorized", { status: 401 });
  const body = JSON.stringify(await exportAll(await getDb()), null, 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="dsa-tracker-${studyDate()}.json"`,
      "cache-control": "no-store",
    },
  });
}

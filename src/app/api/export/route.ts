import { getDb } from "@/db";
import { exportAll } from "@/db/store";
import { currentUser } from "@/lib/auth";
import { studyDate } from "@/lib/game/studyDay";

export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const body = JSON.stringify(await exportAll(await getDb(), user.id), null, 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="dsa-tracker-${studyDate()}.json"`,
      "cache-control": "no-store",
    },
  });
}

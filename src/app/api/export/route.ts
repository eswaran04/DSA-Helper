import { getDb } from "@/db";
import { currentUser } from "@/lib/auth";
import { backupParts } from "@/lib/backup";
import { studyDate } from "@/lib/game/studyDay";

export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const parts = backupParts(await getDb(), user.id);
  const text = new TextEncoder();
  // Sent in pieces, because Vercel stops any other response at 4.5 MB. An error breaks the download off.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(text.encode(value));
    },
    async cancel() { await parts.return(undefined); },
  });
  return new Response(body, {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="dsa-tracker-${studyDate()}.json"`,
      "cache-control": "no-store",
    },
  });
}

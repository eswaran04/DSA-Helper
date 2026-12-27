import { getDb } from "@/db";
import { loadAll } from "@/db/store";
import { requireUser } from "./auth";
import { studyDate } from "./game/studyDay";
import { buildOverview } from "./overview";

/** Loads everything a page needs, after checking the login. */
export async function getOverview(keepGoing = false) {
  const user = await requireUser();
  const db = await getDb();
  const now = new Date();
  const data = await loadAll(db, user.id);
  return { db, user, now, data, o: buildOverview(data, studyDate(now), keepGoing) };
}

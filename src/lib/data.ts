import { getDb } from "@/db";
import { loadAll } from "@/db/store";
import { requireLogin } from "./auth";
import { studyDate } from "./game/studyDay";
import { buildOverview } from "./overview";

/** Loads everything a page needs, after checking the login. */
export async function getOverview(keepGoing = false) {
  await requireLogin();
  const db = await getDb();
  const now = new Date();
  const data = await loadAll(db);
  return { db, now, data, o: buildOverview(data, studyDate(now), keepGoing) };
}

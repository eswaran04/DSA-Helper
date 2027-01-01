import { boardIds, imageKeys, loadBoard, loadImage } from "@/db/boards";
import { exportAll, type Db } from "@/db/store";

/** One more list at the end of the file, loading each entry only when it is its turn. */
async function* list<T>(name: string, keys: T[], load: (key: T) => Promise<object | null>) {
  yield `,\n  "${name}": [`;
  let comma = "";
  for (const key of keys) {
    const entry = await load(key);
    // It may have been deleted since the keys were read.
    if (!entry) continue;
    yield `${comma}\n    ${JSON.stringify(entry)}`;
    comma = ",";
  }
  yield "\n  ]";
}

/** Everything a person has, as one JSON file in pieces. Boards and images can be too much to hold or send at once. */
export async function* backupParts(db: Db, user: number): AsyncGenerator<string> {
  yield JSON.stringify(await exportAll(db, user), null, 2).replace(/\n}$/, "");
  yield* list("boards", await boardIds(db, user), async (problemId) => {
    const board = await loadBoard(db, user, problemId);
    return board?.version ? { problemId, ...board } : null;
  });
  yield* list("boardImages", await imageKeys(db, user), async ({ problemId, fileId }) => {
    const image = await loadImage(db, user, problemId, fileId);
    return image && { problemId, fileId, mimeType: image.mimeType, base64: Buffer.from(image.bytes).toString("base64") };
  });
  yield "\n}\n";
}

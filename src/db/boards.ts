import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { imagesIn, type Board, type BoardElement } from "@/lib/board/scene";
import { lock } from "./lock";
import { boardImages, boards, problems } from "./schema";
import type { Db } from "./store";

// As in store.ts, every function takes the person's ID first and touches only their rows.
// An item's ID may come from the browser, so it is always looked up together with the person.

/** No new images above this many bytes. Neon's free plan refuses every write at 1 GB, results included. */
export const DATABASE_LIMIT = 800_000_000;

const ownItem = (user: number, problem: number) => and(eq(problems.userId, user), eq(problems.id, problem));
const ownBoard = (user: number, problem: number) => and(eq(boards.userId, user), eq(boards.problemId, problem));
const ownImages = (user: number, problem: number) => and(eq(boardImages.userId, user), eq(boardImages.problemId, problem));

/** The items that have something on their board. */
export async function boardIds(db: Db, user: number): Promise<number[]> {
  const rows = await db.select({ id: boards.problemId }).from(boards).where(eq(boards.userId, user)).orderBy(asc(boards.problemId));
  return rows.map((r) => r.id);
}

export async function findItem(db: Db, user: number, problem: number) {
  const [item] = await db.select({ id: problems.id, title: problems.title, link: problems.link }).from(problems).where(ownItem(user, problem));
  return item ?? null;
}

/** Empty for an item without a board, and null when the item is not the person's. */
export async function loadBoard(db: Db, user: number, problem: number): Promise<Board | null> {
  const [board] = await db.select({ version: boards.version, elements: boards.elements, background: boards.background }).from(boards).where(ownBoard(user, problem));
  if (board) return board;
  return (await findItem(db, user, problem)) && { version: null, elements: [], background: null };
}

export interface BoardSave {
  /** The version the drawing was made from. */
  base: string | null;
  /** The new version, made by the browser so that it can recognise its own save. */
  version: string;
  elements: BoardElement[];
  background: string | null;
}

export type Saved =
  | { status: "saved"; version: string | null }
  | { status: "conflict"; version: string | null }
  | { status: "missing"; files: string[] }
  | { status: "gone" };

/** Saves nothing when the board has changed since `base`, or uses an image that is not stored yet. */
export function saveBoard(db: Db, user: number, problem: number, { base, version, elements, background }: BoardSave, now = new Date()): Promise<Saved> {
  return db.transaction(async (tx): Promise<Saved> => {
    await lock(tx, user);
    const [current] = await tx.select({ version: boards.version }).from(problems).leftJoin(boards, eq(boards.problemId, problems.id)).where(ownItem(user, problem));
    if (!current) return { status: "gone" };
    if (current.version !== base) return { status: "conflict", version: current.version };

    const images = ownImages(user, problem);
    const used = imagesIn(elements);
    if (used.length > 0) {
      const held = await tx.select({ id: boardImages.fileId }).from(boardImages).where(and(images, inArray(boardImages.fileId, used)));
      const stored = new Set(held.map((r) => r.id));
      const files = used.filter((f) => !stored.has(f));
      if (files.length > 0) return { status: "missing", files };
    }

    await tx.delete(boardImages).where(used.length > 0 ? and(images, notInArray(boardImages.fileId, used)) : images);
    if (elements.length === 0) {
      await tx.delete(boards).where(ownBoard(user, problem));
      return { status: "saved", version: null };
    }
    const drawn = { version, elements, background, updatedAt: now };
    await tx.insert(boards).values({ userId: user, problemId: problem, ...drawn })
      .onConflictDoUpdate({ target: boards.problemId, set: drawn, setWhere: eq(boards.userId, user) });
    return { status: "saved", version };
  });
}

/** Every image a person has, without what is in it. */
export const imageKeys = (db: Db, user: number): Promise<{ problemId: number; fileId: string }[]> =>
  db.select({ problemId: boardImages.problemId, fileId: boardImages.fileId }).from(boardImages)
    .where(eq(boardImages.userId, user)).orderBy(asc(boardImages.problemId), asc(boardImages.fileId));

export async function loadImage(db: Db, user: number, problem: number, file: string) {
  const [image] = await db.select({ mimeType: boardImages.mimeType, bytes: boardImages.bytes }).from(boardImages)
    .where(and(ownImages(user, problem), eq(boardImages.fileId, file)));
  return image ?? null;
}

/** The ID stands for what is in the image, so one that is already stored is left as it is. */
export async function saveImage(
  db: Db, user: number, problem: number, file: string, image: { mimeType: string; bytes: Uint8Array }, now = new Date(), limit = DATABASE_LIMIT,
): Promise<"stored" | "gone" | "full"> {
  const [known] = await db.select({ id: boardImages.fileId }).from(boardImages).where(and(ownImages(user, problem), eq(boardImages.fileId, file)));
  if (known) return "stored";
  const [item] = await db.select({ full: sql<boolean>`pg_database_size(current_database()) >= ${limit}::bigint` }).from(problems).where(ownItem(user, problem));
  if (!item) return "gone";
  if (item.full) return "full";
  await db.insert(boardImages).values({ userId: user, problemId: problem, fileId: file, ...image, createdAt: now }).onConflictDoNothing();
  return "stored";
}

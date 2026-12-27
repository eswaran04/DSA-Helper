import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { studyDate } from "@/lib/game/studyDay";
import { appSettings, logins, pushSubscriptions, settings, users } from "./schema";
import { DEFAULT_START, type Db } from "./store";

export interface Identity {
  /** Google's permanent account ID. */
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

export interface User {
  id: number;
  email: string | null;
  name: string | null;
  isOwner: boolean;
}

export type Admission = { status: "in"; userId: number } | { status: "closed" | "blocked" | "unverified" };

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function signupsOpen(db: Db): Promise<boolean> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.id, 1));
  return row?.signupsOpen ?? false;
}

export async function setSignupsOpen(db: Db, open: boolean) {
  await db.insert(appSettings).values({ id: 1, signupsOpen: open })
    .onConflictDoUpdate({ target: appSettings.id, set: { signupsOpen: open } });
}

/** Decides whether a person Google has identified may come in, and creates their account if so. */
export function admit(db: Db, who: Identity, ownerEmail: string, now = new Date()): Promise<Admission> {
  return db.transaction(async (tx): Promise<Admission> => {
    if (!who.emailVerified) return { status: "unverified" };
    // One at a time, so a double click cannot create two accounts.
    await tx.execute(sql`select pg_advisory_xact_lock(4241)`);
    const profile = { email: who.email.trim(), name: who.name };

    const [known] = await tx.select().from(users).where(eq(users.googleSub, who.sub));
    if (known) {
      if (known.blockedAt) return { status: "blocked" };
      await tx.update(users).set(profile).where(eq(users.id, known.id));
      return { status: "in", userId: known.id };
    }
    if (sameEmail(who.email, ownerEmail)) {
      // Works once. After that the owner is known by Google ID, whatever the email.
      const [claimed] = await tx.update(users).set({ ...profile, googleSub: who.sub })
        .where(and(eq(users.isOwner, true), isNull(users.googleSub))).returning({ id: users.id });
      if (claimed) return { status: "in", userId: claimed.id };
    }
    if (!(await signupsOpen(tx))) return { status: "closed" };

    const [created] = await tx.insert(users).values({ ...profile, googleSub: who.sub, createdAt: now }).returning({ id: users.id });
    const today = studyDate(now);
    await tx.insert(settings).values({ userId: created.id, startDate: today > DEFAULT_START ? today : DEFAULT_START });
    return { status: "in", userId: created.id };
  });
}

// Logins

export const LOGIN_DAYS = 180;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createLogin(db: Db, userId: number, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(logins).values({ tokenHash: hash(token), userId, expiresAt: new Date(now.getTime() + LOGIN_DAYS * 86_400_000) });
  return token;
}

export async function findLogin(db: Db, token: string, now = new Date()): Promise<User | null> {
  const [row] = await db.select({ id: users.id, email: users.email, name: users.name, isOwner: users.isOwner })
    .from(logins).innerJoin(users, eq(users.id, logins.userId))
    .where(and(eq(logins.tokenHash, hash(token)), gt(logins.expiresAt, now), isNull(users.blockedAt)));
  return row ?? null;
}

export async function endLogin(db: Db, token: string) {
  await db.delete(logins).where(eq(logins.tokenHash, hash(token)));
}

// Owner tools

/** People who have joined, without anything about their studying. */
export const listPeople = (db: Db) =>
  db.select({ id: users.id, email: users.email, name: users.name, isOwner: users.isOwner, blockedAt: users.blockedAt, createdAt: users.createdAt })
    .from(users).where(isNotNull(users.googleSub)).orderBy(asc(users.id));

/** Blocks or unblocks a member. Their data stays. Returns false for the owner or an unknown person. */
export function setBlocked(db: Db, userId: number, blocked: boolean, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const changed = await tx.update(users).set({ blockedAt: blocked ? now : null })
      .where(and(eq(users.id, userId), eq(users.isOwner, false))).returning({ id: users.id });
    if (changed.length > 0 && blocked) await tx.delete(logins).where(eq(logins.userId, userId));
    return changed.length > 0;
  });
}

/** Everyone who should be considered for reminders. */
export async function peopleWithReminders(db: Db): Promise<number[]> {
  const rows = await db.selectDistinct({ id: users.id }).from(users)
    .innerJoin(pushSubscriptions, eq(pushSubscriptions.userId, users.id)).where(isNull(users.blockedAt)).orderBy(asc(users.id));
  return rows.map((r) => r.id);
}

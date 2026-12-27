import { beforeEach, describe, expect, it } from "vitest";
import * as accounts from "@/db/accounts";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import { emptyDb } from "./testDb";

const OWNER = "Owner@Gmail.com ";
const now = new Date("2026-12-28T10:00:00+05:30");
const person = (sub: string, email: string, emailVerified = true) => ({ sub, email, emailVerified, name: sub });
let db: Db;
const admit = (p: ReturnType<typeof person>, at = now) => accounts.admit(db, p, OWNER, at);

beforeEach(async () => { db = await emptyDb({ claimed: false }); });

describe("who can get in", () => {
  it("lets the owner in while sign-ups are closed, onto the existing data", async () => {
    expect(await admit(person("o1", "owner@gmail.com"))).toEqual({ status: "in", userId: 1 });
    expect(await admit(person("o1", "owner@gmail.com"))).toEqual({ status: "in", userId: 1 });
  });
  it("keeps the owner after an email change, and never hands the account to someone else", async () => {
    await admit(person("o1", "owner@gmail.com"));
    expect(await admit(person("o1", "renamed@gmail.com"))).toEqual({ status: "in", userId: 1 });
    expect(await admit(person("thief", "owner@gmail.com"))).toEqual({ status: "closed" });
  });
  it("refuses a new person while closed, and lets them in while open", async () => {
    expect(await admit(person("m1", "m1@x.com"))).toEqual({ status: "closed" });
    await accounts.setSignupsOpen(db, true);
    const r = await admit(person("m1", "m1@x.com"));
    expect(r).toMatchObject({ status: "in" });
    await accounts.setSignupsOpen(db, false);
    expect(await admit(person("m1", "m1@x.com"))).toEqual(r);
    expect(await admit(person("m2", "m2@x.com"))).toEqual({ status: "closed" });
  });
  it("always refuses an unverified email", async () => {
    await accounts.setSignupsOpen(db, true);
    expect(await admit(person("o1", "owner@gmail.com", false))).toEqual({ status: "unverified" });
    expect(await admit(person("m1", "m1@x.com", false))).toEqual({ status: "unverified" });
  });
  it("starts a new person on 1 January 2027, or the day they join if later", async () => {
    await accounts.setSignupsOpen(db, true);
    const early = await admit(person("m1", "a@x.com"));
    const late = await admit(person("m2", "b@x.com"), new Date("2027-03-02T10:00:00+05:30"));
    const start = async (r: accounts.Admission) => (await store.loadAll(db, r.status === "in" ? r.userId : 0)).startDate;
    expect(await start(early)).toBe("2027-01-01");
    expect(await start(late)).toBe("2027-03-02");
  });
});

describe("logins", () => {
  const join = async (sub: string) => {
    await accounts.setSignupsOpen(db, true);
    const r = await admit(person(sub, `${sub}@x.com`));
    if (r.status !== "in") throw new Error("not admitted");
    return r.userId;
  };
  it("finds the person until logout or expiry, and stores no usable token", async () => {
    const id = await join("m1");
    const token = await accounts.createLogin(db, id, now);
    expect(await accounts.findLogin(db, token, now)).toMatchObject({ id, email: "m1@x.com", isOwner: false });
    expect(await accounts.findLogin(db, "wrong", now)).toBeNull();
    expect(await accounts.findLogin(db, token, new Date(now.getTime() + 181 * 86_400_000))).toBeNull();
    const { rows } = (await db.execute("select token_hash from logins")) as unknown as { rows: { token_hash: string }[] };
    expect(rows[0].token_hash).not.toContain(token);
    await accounts.endLogin(db, token);
    expect(await accounts.findLogin(db, token, now)).toBeNull();
  });
  it("puts a blocked person out at once, and lets them back when unblocked", async () => {
    const id = await join("m1");
    const token = await accounts.createLogin(db, id, now);
    expect(await accounts.setBlocked(db, id, true, now)).toBe(true);
    expect(await accounts.findLogin(db, token, now)).toBeNull();
    expect(await admit(person("m1", "m1@x.com"))).toEqual({ status: "blocked" });
    await accounts.setBlocked(db, id, false, now);
    expect(await accounts.findLogin(db, token, now)).toBeNull();
    expect(await admit(person("m1", "m1@x.com"))).toEqual({ status: "in", userId: id });
  });
  it("cannot block the owner", async () => {
    expect(await accounts.setBlocked(db, 1, true, now)).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as accounts from "@/db/accounts";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import { emptyDb } from "./testDb";

let db: Db;
let token: string | undefined;
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (token ? { value: token } : undefined), delete: () => { token = undefined; } }) }));
vi.mock("@/db", () => ({ getDb: async () => db }));
const actions = await import("@/app/actions");

const row = { title: "Mine", day: 1, dayLabel: "1", sort: 0, link: null, topic: null, difficulty: null, hint: null, subject: null, sprint: null, doneBefore: null };
beforeEach(async () => { db = await emptyDb(); token = undefined; });

describe("actions called directly", () => {
  it("refuse someone who is not logged in, every one of them", async () => {
    const calls: { [K in keyof typeof actions]: Parameters<(typeof actions)[K]> } = {
      logout: [null], startStudy: [null], stopStudy: [null], undoResult: [1], pickSlot: ["evening"], checkImport: [[row]], saveImport: [[row]],
      logResult: [{ problemId: 1, outcome: "alone", confidence: 3, note: "" }],
      saveProblem: [null, { title: "Mine", day: 1, link: "", topic: "", difficulty: null, hint: "", doneBefore: false }],
      deleteProblem: [1], swapDays: [1, 2], setStartDate: ["2027-01-01"], removeSubscription: ["https://push/two"], sendTest: [],
      saveSubscription: [{ endpoint: "https://fcm.googleapis.com/two", keys: { p256dh: "a", auth: "b" } }],
      setSignups: [true], setBlocked: [2, true],
    };
    for (const [name, args] of Object.entries(calls)) {
      const action = actions[name as keyof typeof actions] as (...a: unknown[]) => Promise<unknown>;
      await expect(action(...args), name).rejects.toThrow("redirect /login");
    }
  });
  it("refuse owner tools to a member", async () => {
    token = await accounts.createLogin(db, 2);
    await expect(actions.setSignups(true)).rejects.toThrow("Only the owner");
    await expect(actions.setBlocked(1, true)).rejects.toThrow("Only the owner");
    expect(await accounts.signupsOpen(db)).toBe(false);
  });
  it("write to the account that is logged in", async () => {
    token = await accounts.createLogin(db, 2);
    await actions.saveImport([row]);
    expect(await store.listProblems(db, 2)).toHaveLength(1);
    expect(await store.listProblems(db, 1)).toHaveLength(0);
  });
  it("accept push addresses only from real push services", async () => {
    token = await accounts.createLogin(db, 2);
    const keys = { p256dh: "a", auth: "b" };
    for (const host of ["169.254.169.254", "example.com", "fcm.googleapis.com.evil.com", "evilpush.apple.com", "fcm.googleapis.com:8443", "a@evil.com"]) {
      expect(await actions.saveSubscription({ endpoint: `https://${host}/x`, keys }), host).toBe(false);
    }
    for (const host of ["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com", "wns2-sg2p.notify.windows.com"]) {
      expect(await actions.saveSubscription({ endpoint: `https://${host}/x`, keys }), host).toBe(true);
    }
    expect(await store.listSubscriptions(db, 2)).toHaveLength(4);
  });
  it("log out for good and stop this device's reminders", async () => {
    const mine = token = await accounts.createLogin(db, 2);
    await store.saveSubscription(db, 2, { endpoint: "https://push/two", p256dh: "a", auth: "b" });
    await expect(actions.logout("https://push/two")).rejects.toThrow("redirect /login");
    expect(await accounts.findLogin(db, mine)).toBeNull();
    expect(await store.listSubscriptions(db, 2)).toEqual([]);
  });
});

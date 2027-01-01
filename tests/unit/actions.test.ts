import { beforeEach, describe, expect, it, vi } from "vitest";
import * as accounts from "@/db/accounts";
import { saveBoard } from "@/db/boards";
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
const GONE = "That sheet no longer exists. Reload the page.";
const NEW = { name: "Mine", activate: true };
beforeEach(async () => { db = await emptyDb(); token = undefined; });

describe("actions called directly", () => {
  it("refuse someone who is not logged in, every one of them", async () => {
    const calls: { [K in keyof typeof actions]: Parameters<(typeof actions)[K]> } = {
      logout: [null], startStudy: [null], stopStudy: [null], undoResult: [1], pickSlot: ["evening"], checkImport: [[row], NEW], saveImport: [[row], NEW],
      switchSheet: [1], renameSheet: [1, "Mine"], deleteSheet: [1],
      logResult: [{ problemId: 1, outcome: "alone", confidence: 3, note: "" }],
      saveProblem: [1, null, { title: "Mine", day: 1, link: "", topic: "", difficulty: null, hint: "", doneBefore: false }],
      deleteProblem: [1, 1], swapDays: [1, 1, 2], setStartDate: ["2027-01-01"], removeSubscription: ["https://push/two"], sendTest: [],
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
    await actions.saveImport([row], NEW);
    expect(await store.listProblems(db, 2)).toHaveLength(1);
    expect(await store.listProblems(db, 1)).toHaveLength(0);
  });
  it("refuse another person's sheet", async () => {
    const theirs = (await store.applyImport(db, 1, [row], NEW))!;
    token = await accounts.createLogin(db, 2);
    const edit = { title: "Hacked", day: 1, link: "", topic: "", difficulty: null, hint: "", doneBefore: false };
    expect(await actions.checkImport([row], { sheet: theirs })).toEqual({ ok: false, message: GONE });
    await expect(actions.saveImport([row], { sheet: theirs })).rejects.toThrow();
    expect(await actions.saveProblem(theirs, null, edit)).toBe(GONE);
    expect(await actions.switchSheet(theirs)).toBe(GONE);
    expect(await actions.renameSheet(theirs, "Hacked")).toBe(GONE);
    expect(await actions.deleteSheet(theirs)).toBe(GONE);
    expect(await store.listSheets(db, 1)).toEqual([{ id: theirs, name: "Mine", active: true }]);
  });
  it("ask for a sheet name that fits", async () => {
    token = await accounts.createLogin(db, 2);
    for (const name of ["", "   ", "x".repeat(61)]) {
      expect(await actions.checkImport([row], { name, activate: true }), name).toMatchObject({ ok: false });
      await expect(actions.saveImport([row], { name, activate: true }), name).rejects.toThrow();
    }
    const sheet = await actions.saveImport([row], { name: "  Spring ", activate: true });
    expect(await actions.renameSheet(sheet, " ")).toBe("Give the sheet a name.");
    expect(await actions.renameSheet(sheet, " Autumn ")).toBeNull();
    expect((await store.listSheets(db, 2)).map((s) => s.name)).toEqual(["Autumn"]);
  });
  it("switch and delete a person's own sheets", async () => {
    token = await accounts.createLogin(db, 2);
    const one = await actions.saveImport([row], NEW);
    const two = await actions.saveImport([row], { name: "Two", activate: false });
    expect(await actions.deleteSheet(one)).toBe("Make another sheet active first, then delete this one.");
    expect(await actions.switchSheet(two)).toBeNull();
    expect(await actions.deleteSheet(one)).toBeNull();
    expect(await store.listSheets(db, 2)).toEqual([{ id: two, name: "Two", active: true }]);
  });
  it("say why an item cannot be deleted", async () => {
    token = await accounts.createLogin(db, 2);
    const sheet = await actions.saveImport([row, { ...row, title: "Drawn", sort: 1 }], NEW);
    const [solved, drawn] = (await store.listProblems(db, 2)).map((p) => p.id);
    await store.logAttempt(db, 2, { problemId: solved, outcome: "alone", confidence: 3, note: null });
    await saveBoard(db, 2, drawn, { base: null, version: crypto.randomUUID(), elements: [{ id: "s", type: "freedraw" }], background: null });
    expect(await actions.deleteProblem(sheet, solved)).toBe("This problem has results, so it stays in your history.");
    expect(await actions.deleteProblem(sheet, drawn)).toBe("This problem has a board. Clear the board first, then delete it.");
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

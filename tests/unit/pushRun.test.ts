import { beforeEach, describe, expect, it } from "vitest";
import * as store from "@/db/store";
import { setBlocked } from "@/db/accounts";
import { runPush, runPushForAll } from "@/lib/push/run";
import type { Send } from "@/lib/push/send";
import { emptyDb } from "./testDb";

let db: store.Db;
let sent: string[];
const send: Send = async (s, payload) => {
  if (s.endpoint.includes("gone")) return "gone";
  sent.push(JSON.parse(payload).title);
  return "sent";
};
const evening = new Date("2027-01-02T21:00:00+05:30");

beforeEach(async () => {
  db = await emptyDb();
  sent = [];
  await store.saveSubscription(db, 1, { endpoint: "https://push/ok", p256dh: "a", auth: "b" });
  await store.saveSubscription(db, 1, { endpoint: "https://push/gone", p256dh: "a", auth: "b" });
});

describe("runPush", () => {
  it("sends once when the scheduler calls twice, and drops dead devices", async () => {
    expect(await runPush(db, 1, "risk", send, evening)).toEqual({ status: "sent", devices: 1 });
    expect(await runPush(db, 1, "risk", send, evening)).toEqual({ status: "repeat" });
    expect(sent).toHaveLength(1);
    expect((await store.listSubscriptions(db, 1)).map((s) => s.endpoint)).toEqual(["https://push/ok"]);
  });
  it("stays quiet once today counts", async () => {
    await store.startSession(db, 1, null, new Date("2027-01-02T19:00:00+05:30"));
    await store.stopSession(db, 1, null, new Date("2027-01-02T19:10:00+05:30"));
    expect(await runPush(db, 1, "risk", send, evening)).toEqual({ status: "quiet" });
  });
  it("still warns when a timer was left running since morning", async () => {
    await store.startSession(db, 1, null, new Date("2027-01-02T07:00:00+05:30"));
    expect(await runPush(db, 1, "risk", send, evening)).toMatchObject({ status: "sent" });
  });
  it("does not interrupt a session that is under way", async () => {
    await store.startSession(db, 1, null, new Date("2027-01-02T20:30:00+05:30"));
    expect(await runPush(db, 1, "risk", send, evening)).toEqual({ status: "quiet" });
  });
  it("stays quiet before the start date", async () => {
    await store.setStartDate(db, 1, "2027-02-01");
    expect(await runPush(db, 1, "risk", send, evening)).toEqual({ status: "quiet" });
  });
  it("follows the slot picked for today", async () => {
    expect(await runPush(db, 1, "night", send, evening)).toEqual({ status: "quiet" });
    await store.setSlot(db, 1, "2027-01-02", "night");
    expect(await runPush(db, 1, "night", send, evening)).toMatchObject({ status: "sent" });
    expect(await runPush(db, 1, "risk", send, evening)).toEqual({ status: "quiet" });
  });
});

describe("runPushForAll", () => {
  beforeEach(() => store.saveSubscription(db, 2, { endpoint: "https://push/two", p256dh: "a", auth: "b" }));

  it("decides for each person separately", async () => {
    await store.startSession(db, 1, null, new Date("2027-01-02T19:00:00+05:30"));
    await store.stopSession(db, 1, null, new Date("2027-01-02T19:10:00+05:30"));
    expect(await runPushForAll(db, "risk", send, evening)).toEqual({ sent: 1, quiet: 1, repeat: 0, failed: 0 });
    expect(await runPushForAll(db, "risk", send, evening)).toEqual({ sent: 0, quiet: 1, repeat: 1, failed: 0 });
  });
  it("carries on after one person's failure", async () => {
    const flaky: Send = async (s, p) => { if (s.endpoint.includes("ok")) throw new Error("boom"); return send(s, p); };
    expect(await runPushForAll(db, "risk", flaky, evening)).toEqual({ sent: 1, quiet: 0, repeat: 0, failed: 1 });
  });
  it("skips blocked people", async () => {
    await setBlocked(db, 2, true);
    expect(await runPushForAll(db, "risk", send, evening)).toMatchObject({ sent: 1 });
    expect(sent).toHaveLength(1);
  });
});

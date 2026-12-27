import { beforeEach, describe, expect, it } from "vitest";
import * as store from "@/db/store";
import { runPush } from "@/lib/push/run";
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
  await store.saveSubscription(db, { endpoint: "https://push/ok", p256dh: "a", auth: "b" });
  await store.saveSubscription(db, { endpoint: "https://push/gone", p256dh: "a", auth: "b" });
});

describe("runPush", () => {
  it("sends once when the scheduler calls twice, and drops dead devices", async () => {
    expect(await runPush(db, "risk", send, evening)).toEqual({ status: "sent", devices: 1 });
    expect(await runPush(db, "risk", send, evening)).toEqual({ status: "repeat" });
    expect(sent).toHaveLength(1);
    expect((await store.listSubscriptions(db)).map((s) => s.endpoint)).toEqual(["https://push/ok"]);
  });
  it("stays quiet once today counts", async () => {
    await store.startSession(db, null, new Date("2027-01-02T19:00:00+05:30"));
    await store.stopSession(db, null, new Date("2027-01-02T19:10:00+05:30"));
    expect(await runPush(db, "risk", send, evening)).toEqual({ status: "quiet" });
  });
  it("still warns when a timer was left running since morning", async () => {
    await store.startSession(db, null, new Date("2027-01-02T07:00:00+05:30"));
    expect(await runPush(db, "risk", send, evening)).toMatchObject({ status: "sent" });
  });
  it("does not interrupt a session that is under way", async () => {
    await store.startSession(db, null, new Date("2027-01-02T20:30:00+05:30"));
    expect(await runPush(db, "risk", send, evening)).toEqual({ status: "quiet" });
  });
  it("stays quiet before the start date", async () => {
    await store.setStartDate(db, "2027-02-01");
    expect(await runPush(db, "risk", send, evening)).toEqual({ status: "quiet" });
  });
  it("follows the slot picked for today", async () => {
    expect(await runPush(db, "night", send, evening)).toEqual({ status: "quiet" });
    await store.setSlot(db, "2027-01-02", "night");
    expect(await runPush(db, "night", send, evening)).toMatchObject({ status: "sent" });
    expect(await runPush(db, "risk", send, evening)).toEqual({ status: "quiet" });
  });
});

import { describe, expect, it } from "vitest";
import { decide, type PushContext } from "@/lib/push/decide";

const ctx: PushContext = { started: true, done: false, studying: false, slot: null, streak: 5, totalDays: 9, nextTitle: "Two Sum" };

describe("decide", () => {
  it("asks for a time each morning", () => {
    expect(decide("morning", ctx)?.body).toContain("Two Sum");
  });
  it("sends a slot push only for the chosen slot", () => {
    expect(decide("evening", ctx)).toBeNull();
    expect(decide("evening", { ...ctx, slot: "afternoon" })).toBeNull();
    expect(decide("evening", { ...ctx, slot: "evening" })).not.toBeNull();
  });
  it("warns about the streak unless the night slot is picked", () => {
    expect(decide("risk", ctx)?.title).toContain("5");
    expect(decide("risk", { ...ctx, slot: "night" })).toBeNull();
    expect(decide("risk", { ...ctx, streak: 0 })).not.toBeNull();
  });
  it("stays quiet when done, studying, or before the start date", () => {
    for (const kind of ["morning", "risk"] as const) {
      expect(decide(kind, { ...ctx, done: true })).toBeNull();
      expect(decide(kind, { ...ctx, studying: true })).toBeNull();
      expect(decide(kind, { ...ctx, started: false })).toBeNull();
    }
  });
});

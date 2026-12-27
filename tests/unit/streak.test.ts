import { describe, expect, it } from "vitest";
import { computeStreak } from "@/lib/game/streak";
import { addDays } from "@/lib/game/studyDay";

const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

describe("computeStreak", () => {
  it("starts empty with one freeze", () => {
    expect(computeStreak([], "2027-01-01")).toMatchObject({
      current: 0, best: 0, totalDays: 0, freezes: 1, todayKept: false, atRisk: false,
    });
  });
  it("does not break while today is still open", () => {
    const s = computeStreak(run("2027-01-01", 3), "2027-01-04");
    expect(s).toMatchObject({ current: 3, freezes: 1, todayKept: false, atRisk: true });
  });
  it("covers one missed day with a freeze and does not count it", () => {
    const s = computeStreak(["2027-01-01", "2027-01-02", "2027-01-04"], "2027-01-04");
    expect(s).toMatchObject({ current: 3, freezes: 0, totalDays: 3 });
    expect(s.frozenDates).toEqual(["2027-01-03"]);
    expect(s.returnDates).toEqual([]);
  });
  it("shows a freeze as used before you come back", () => {
    const s = computeStreak(["2027-01-01"], "2027-01-03");
    expect(s).toMatchObject({ current: 1, freezes: 0 });
    expect(s.frozenDates).toEqual(["2027-01-02"]);
  });
  it("resets when a day is missed with no freeze left", () => {
    const s = computeStreak(["2027-01-01", "2027-01-03", "2027-01-05"], "2027-01-05");
    expect(s).toMatchObject({ current: 1, best: 2, totalDays: 3 });
    expect(s.returnDates).toEqual(["2027-01-05"]);
  });
  it("keeps freezes when the gap is longer than they cover", () => {
    const back = computeStreak(["2027-01-01", "2027-01-10"], "2027-01-10");
    expect(back).toMatchObject({ current: 1, freezes: 1 });
    expect(back.frozenDates).toEqual([]);
    expect(back.returnDates).toEqual(["2027-01-10"]);
    const away = computeStreak(["2027-01-01"], "2027-01-10");
    expect(away).toMatchObject({ current: 0, best: 1, totalDays: 1, freezes: 1, atRisk: false });
  });
  it("earns a freeze every 7 days and holds at most 2", () => {
    expect(computeStreak(run("2027-01-01", 7), "2027-01-07").freezes).toBe(2);
    expect(computeStreak(run("2027-01-01", 21), "2027-01-21").freezes).toBe(2);
  });
  it("ignores duplicate and unsorted dates", () => {
    const s = computeStreak(["2027-01-02", "2027-01-01", "2027-01-02"], "2027-01-02");
    expect(s).toMatchObject({ current: 2, totalDays: 2 });
  });
});

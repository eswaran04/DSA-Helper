import { describe, expect, it } from "vitest";
import { summarise } from "@/lib/game/days";
import type { Attempt, Session } from "@/lib/game/types";
import { computeXp, levelFor } from "@/lib/game/xp";

const at = (problemId: number, studyDate: string, outcome: Attempt["outcome"], completedSet = false): Attempt =>
  ({ problemId, studyDate, outcome, confidence: 3, completedSet });
const xp = (a: Attempt[], s: Session[] = [], returns: string[] = []) => computeXp(a, summarise(a, s), returns);

describe("summarise", () => {
  it("keeps a day at 10 minutes or one attempt, not below", () => {
    const d = summarise([at(1, "2027-01-03", "stuck")], [
      { studyDate: "2027-01-01", minutes: 9 },
      { studyDate: "2027-01-02", minutes: 4 },
      { studyDate: "2027-01-02", minutes: 6 },
    ]);
    expect(d.get("2027-01-01")?.kept).toBe(false);
    expect(d.get("2027-01-02")?.kept).toBe(true);
    expect(d.get("2027-01-03")?.kept).toBe(true);
  });
  it("marks a full day at 60 minutes or a finished set", () => {
    const d = summarise([at(1, "2027-01-02", "alone", true)], [{ studyDate: "2027-01-01", minutes: 60 }]);
    expect(d.get("2027-01-01")?.full).toBe(true);
    expect(d.get("2027-01-02")?.full).toBe(true);
  });
});

describe("computeXp", () => {
  it("rewards every outcome", () => {
    expect(xp([at(1, "2027-01-01", "alone")]).total).toBe(35);
    expect(xp([at(1, "2027-01-01", "hint")]).total).toBe(25);
    expect(xp([at(1, "2027-01-01", "stuck")]).total).toBe(20);
  });
  it("caps minutes at 90 a day", () => {
    expect(xp([], [{ studyDate: "2027-01-01", minutes: 200 }]).total).toBe(90 + 30);
  });
  it("pays the comeback bonus once per problem", () => {
    const a = [at(1, "2027-01-01", "stuck"), at(1, "2027-01-04", "alone"), at(1, "2027-01-11", "alone")];
    const r = xp(a);
    expect(r.total).toBe(20 + (35 + 25) + 35);
    expect(r.comebacks).toEqual([{ problemId: 1, stuckOn: "2027-01-01", solvedOn: "2027-01-04" }]);
  });
  it("pays the full-day and first-day-back bonuses", () => {
    expect(xp([at(1, "2027-01-09", "alone", true)], [], ["2027-01-09"]).total).toBe(35 + 30 + 30);
  });
  it("reports XP by day", () => {
    const r = xp([at(1, "2027-01-01", "stuck"), at(2, "2027-01-02", "alone")]);
    expect(r.byDay.get("2027-01-01")).toBe(20);
    expect(r.byDay.get("2027-01-02")).toBe(35);
  });
});

describe("levelFor", () => {
  it("costs 100 x L to leave level L", () => {
    expect(levelFor(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelFor(99)).toEqual({ level: 1, into: 99, need: 100 });
    expect(levelFor(100)).toEqual({ level: 2, into: 0, need: 200 });
    expect(levelFor(300)).toEqual({ level: 3, into: 0, need: 300 });
  });
});

import { describe, expect, it } from "vitest";
import { reviewForToday, reviewQueue } from "@/lib/game/reviews";
import type { Attempt } from "@/lib/game/types";

const at = (problemId: number, studyDate: string, outcome: Attempt["outcome"]): Attempt =>
  ({ problemId, studyDate, outcome, confidence: 3, completedSet: false });

describe("reviewQueue", () => {
  it("never reviews a problem solved alone", () => {
    expect(reviewQueue([at(1, "2027-01-01", "alone")])).toEqual([]);
  });
  it("brings a stuck problem back after 3, then 7, then 21 days", () => {
    const a = [at(1, "2027-01-01", "stuck")];
    expect(reviewQueue(a)).toEqual([{ problemId: 1, due: "2027-01-04" }]);
    a.push(at(1, "2027-01-04", "alone"));
    expect(reviewQueue(a)).toEqual([{ problemId: 1, due: "2027-01-11" }]);
    a.push(at(1, "2027-01-11", "alone"));
    expect(reviewQueue(a)).toEqual([{ problemId: 1, due: "2027-02-01" }]);
    a.push(at(1, "2027-02-01", "alone"));
    expect(reviewQueue(a)).toEqual([]);
  });
  it("restarts when stuck again, and repeats the step on a hint", () => {
    const a = [at(1, "2027-01-01", "stuck"), at(1, "2027-01-04", "alone"), at(1, "2027-01-11", "hint")];
    expect(reviewQueue(a)).toEqual([{ problemId: 1, due: "2027-01-18" }]);
    a.push(at(1, "2027-01-18", "stuck"));
    expect(reviewQueue(a)).toEqual([{ problemId: 1, due: "2027-01-21" }]);
  });
  it("brings a hint-solved problem back once after 7 days", () => {
    const a = [at(1, "2027-01-01", "hint")];
    expect(reviewQueue(a)).toEqual([{ problemId: 1, due: "2027-01-08" }]);
    a.push(at(1, "2027-01-08", "alone"));
    expect(reviewQueue(a)).toEqual([]);
  });
});

describe("reviewForToday", () => {
  const a = [at(1, "2027-01-02", "stuck"), at(2, "2027-01-01", "stuck")];
  it("offers only the oldest due problem", () => {
    expect(reviewForToday(a, "2027-01-10")).toBe(2);
  });
  it("offers nothing before the due date", () => {
    expect(reviewForToday(a, "2027-01-03")).toBeNull();
  });
  it("offers no second review on the same day", () => {
    expect(reviewForToday([...a, at(2, "2027-01-10", "alone")], "2027-01-10")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { todayView } from "@/lib/game/schedule";
import type { Attempt } from "@/lib/game/types";

const problems = [
  { id: 1, day: 1, sort: 0 }, { id: 2, day: 1, sort: 1 },
  { id: 3, day: 2, sort: 0 }, { id: 4, day: 2, sort: 1 },
];
const at = (problemId: number, studyDate: string, completedSet = false): Attempt =>
  ({ problemId, studyDate, outcome: "alone", confidence: 3, completedSet });

describe("todayView", () => {
  it("reports an empty plan", () => {
    expect(todayView([], [], "2027-01-01").state).toBe("empty");
  });
  it("starts at the first plan day", () => {
    const v = todayView(problems, [], "2027-01-01");
    expect(v).toMatchObject({ state: "active", day: 1 });
    expect(v.problems.map((p) => p.id)).toEqual([1, 2]);
  });
  it("does not build a backlog after missed days", () => {
    const v = todayView(problems, [at(1, "2027-01-01"), at(2, "2027-01-01", true)], "2027-01-20");
    expect(v).toMatchObject({ state: "active", day: 2 });
    expect(v.problems.map((p) => p.id)).toEqual([3, 4]);
  });
  it("carries a half-done day over with only what is left", () => {
    const v = todayView(problems, [at(1, "2027-01-01")], "2027-01-02");
    expect(v).toMatchObject({ state: "active", day: 1 });
    expect(v.problems.map((p) => p.id)).toEqual([2]);
  });
  it("keeps problems done today visible", () => {
    const v = todayView(problems, [at(1, "2027-01-01")], "2027-01-01");
    expect(v.problems.map((p) => [p.id, p.doneToday])).toEqual([[1, true], [2, false]]);
  });
  it("shows the set as done, and the next set only on request", () => {
    const a = [at(1, "2027-01-01"), at(2, "2027-01-01", true)];
    expect(todayView(problems, a, "2027-01-01")).toMatchObject({ state: "setDone", day: 1 });
    expect(todayView(problems, a, "2027-01-01", true)).toMatchObject({ state: "active", day: 2 });
  });
  it("stays on the next set once it has been started", () => {
    const a = [at(1, "2027-01-01"), at(2, "2027-01-01", true), at(3, "2027-01-01")];
    expect(todayView(problems, a, "2027-01-01")).toMatchObject({ state: "active", day: 2 });
  });
  it("does not call a later day done because another sheet finished its item", () => {
    const late = [...problems, { id: 5, day: 40, sort: 0 }];
    expect(todayView(late, [at(5, "2027-01-01", true)], "2027-01-01")).toMatchObject({ state: "active", day: 1 });
  });
  it("reports a finished plan", () => {
    const a = [at(1, "2027-01-01"), at(2, "2027-01-01", true), at(3, "2027-01-02"), at(4, "2027-01-02", true)];
    expect(todayView(problems, a, "2027-01-03").state).toBe("allDone");
  });
});

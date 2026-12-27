import { describe, expect, it } from "vitest";
import { badges } from "@/lib/game/badges";
import { challengesWon, weeklyChallenge } from "@/lib/game/challenge";
import { summarise } from "@/lib/game/days";
import type { Attempt } from "@/lib/game/types";

const at = (problemId: number, studyDate: string, outcome: Attempt["outcome"] = "alone"): Attempt =>
  ({ problemId, studyDate, outcome, confidence: 3, completedSet: false });

describe("weeklyChallenge", () => {
  it("rotates every Monday and stays fixed within a week", () => {
    const ids = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"].map((d) => weeklyChallenge(d, [], new Map()).id);
    expect(new Set(ids.slice(0, 3)).size).toBe(3);
    expect(ids[3]).toBe(ids[0]);
    expect(weeklyChallenge("2027-01-10", [], new Map()).id).toBe(ids[0]);
  });
  it("counts only this week", () => {
    const a = ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"].map((d, i) => at(i, d));
    const sessions = [{ studyDate: "2027-01-03", minutes: 500 }, { studyDate: "2027-01-05", minutes: 60 }];
    const days = summarise(a, sessions);
    const c = weeklyChallenge("2027-01-10", a, days);
    expect(c.progress).toBe({ days: 3, minutes: 60, alone: 3 }[c.id]);
  });
  it("counts the weeks that were won", () => {
    const a = Array.from({ length: 7 }, (_, i) => at(i, `2027-01-${String(4 + i).padStart(2, "0")}`));
    const s = a.map((x) => ({ studyDate: x.studyDate, minutes: 60 }));
    expect(challengesWon(a, summarise(a, s))).toBe(1);
    expect(challengesWon([], new Map())).toBe(0);
  });
});

describe("badges", () => {
  const base = { bestStreak: 0, totalDays: 0, returns: 0, attempts: [] as Attempt[], comebacks: 0, challenges: 0, topicsDone: 0 };
  const earned = (x: Partial<typeof base>) => badges({ ...base, ...x }).filter((b) => b.earned).map((b) => b.id);

  it("starts with none", () => expect(earned({})).toEqual([]));
  it("rewards an honest stuck and coming back", () => {
    expect(earned({ attempts: [at(1, "2027-01-01", "stuck")], returns: 1 })).toEqual(expect.arrayContaining(["honest", "back"]));
  });
  it("counts different problems, not repeats", () => {
    const again = Array.from({ length: 30 }, (_, i) => at(1, `2027-01-${String(i + 1).padStart(2, "0")}`));
    expect(earned({ attempts: again })).not.toContain("p25");
  });
  it("caps shown progress at the target", () => {
    expect(badges({ ...base, bestStreak: 40 }).find((b) => b.id === "week")).toMatchObject({ progress: 7, target: 7, earned: true });
  });
});

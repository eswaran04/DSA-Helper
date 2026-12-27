import { describe, expect, it } from "vitest";
import { addDays, diffDays, isoWeekStart, studyDate } from "@/lib/game/studyDay";

const ist = (s: string) => new Date(`${s}+05:30`);

describe("studyDate", () => {
  it("uses the India calendar date in the evening", () => {
    expect(studyDate(ist("2027-01-05T23:59:00"))).toBe("2027-01-05");
  });
  it("counts 2:59 am for the evening before", () => {
    expect(studyDate(ist("2027-01-06T02:59:00"))).toBe("2027-01-05");
  });
  it("starts a new day from 3 am", () => {
    expect(studyDate(ist("2027-01-06T03:00:00"))).toBe("2027-01-06");
    expect(studyDate(ist("2027-01-06T03:01:00"))).toBe("2027-01-06");
  });
  it("crosses the year boundary", () => {
    expect(studyDate(ist("2027-01-01T01:00:00"))).toBe("2026-12-31");
  });
});

describe("date helpers", () => {
  it("adds and subtracts days across months", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
  it("counts days between dates", () => {
    expect(diffDays("2027-01-01", "2027-01-08")).toBe(7);
  });
  it("finds the Monday of a week", () => {
    expect(isoWeekStart("2027-01-01")).toBe("2026-12-28");
    expect(isoWeekStart("2027-01-04")).toBe("2027-01-04");
    expect(isoWeekStart("2027-01-10")).toBe("2027-01-04");
  });
});

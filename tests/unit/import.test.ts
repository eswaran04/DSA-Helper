import { describe, expect, it } from "vitest";
import { mergePlan } from "@/lib/import/merge";
import { buildRows, guessMapping, parseTable, suggestName } from "@/lib/import/parse";

const read = (text: string) => {
  const t = parseTable(text);
  return buildRows(t.rows, guessMapping(t.headers));
};

describe("parsing", () => {
  it("reads CSV with only day and problem", () => {
    const r = read("day,problem\n1,Two Sum\n2,3Sum");
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.day, x.dayLabel, x.title])).toEqual([[1, "Day 1", "Two Sum"], [2, "Day 2", "3Sum"]]);
  });
  it("reads tab-separated text and common header names", () => {
    const r = read("Day No\tQuestion Name\tURL\tPattern\tLevel\nDay 1\tTwo Sum\thttps://leetcode.com/problems/two-sum/\tHashing\tEasy");
    expect(r.rows[0]).toMatchObject({ day: 1, title: "Two Sum", link: "https://leetcode.com/problems/two-sum/", topic: "Hashing", difficulty: "Easy" });
  });
  it("orders by date, reading day before month", () => {
    const r = read("date,problem\n02/01/2027,B\n1 Jan 2027,A\n2027-02-01,C");
    expect(r.errors).toEqual([]);
    // Labelled by place, so a missed day never leaves an old date on the screen.
    expect(r.rows.map((x) => [x.title, x.day, x.dayLabel])).toEqual([["A", 1, "Day 1"], ["B", 2, "Day 2"], ["C", 3, "Day 3"]]);
  });
  it("fills a blank day from the row above", () => {
    const r = read("day,problem\n1,A\n,B\n2,C");
    expect(r.rows.map((x) => x.day)).toEqual([1, 1, 2]);
  });
  it("reports bad rows with their spreadsheet row number", () => {
    const r = read("day,problem,link\n1,,\nsoon,B,\n2,C,javascript:alert(1)\n3,D,https://x.com/d");
    expect(r.rows.map((x) => x.title)).toEqual(["D"]);
    expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4]);
  });
  it("does not carry a rejected day into the next blank one", () => {
    const r = read("day,problem\n1,A\nsoon,B\n,C");
    expect(r.rows.map((x) => x.title)).toEqual(["A"]);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4]);
  });
  it("rejects impossible dates and mixed day styles", () => {
    expect(read("day,problem\n31/02/2027,A").errors).toHaveLength(1);
    expect(read("day,problem\n1,A\n2,B\n2027-01-03,C").errors.map((e) => e.row)).toEqual([4]);
  });
  it("skips repeats and says so", () => {
    const r = read("day,problem,link\n1,Two Sum,https://leetcode.com/problems/two-sum\n5,Two Sum again,https://leetcode.com/problems/two-sum/?x=1");
    expect(r.rows).toHaveLength(1);
    expect(r.repeats.map((e) => e.row)).toEqual([3]);
  });
  it("keeps commas inside quoted titles", () => {
    expect(read('day,problem\n1,"Sum, Closest"').rows[0].title).toBe("Sum, Closest");
  });
});

describe("mergePlan", () => {
  const rows = read("day,problem,link\n1,Two Sum,https://leetcode.com/problems/two-sum\n2,Valid Anagram,").rows;
  const ex = (id: number, title: string, link: string | null, attempted: boolean, where: "here" | "elsewhere" | "both" | "nowhere" = "here") =>
    ({ id, title, link, attempted, here: where === "here" || where === "both", elsewhere: where === "elsewhere" || where === "both" });

  it("adds everything to an empty plan", () => {
    const m = mergePlan([], rows);
    expect(m.insert).toHaveLength(2);
    expect(m.update).toEqual([]);
  });
  it("matches by link, then by title, keeping ids", () => {
    const m = mergePlan([ex(7, "2-sum", "https://leetcode.com/problems/two-sum/", true), ex(8, " valid  ANAGRAM ", null, false)], rows);
    expect(m.update.map((u) => u.id)).toEqual([7, 8]);
    expect(m.insert).toEqual([]);
  });
  it("never removes a problem that has attempts", () => {
    const m = mergePlan([ex(1, "Old done", null, true), ex(2, "Old open", null, false)], rows);
    expect(m.archive).toEqual([1]);
    expect(m.remove).toEqual([2]);
  });
  it("does not match one stored problem to two rows", () => {
    const two = read("day,problem\n1,A\n2,B").rows;
    const m = mergePlan([ex(1, "A", null, true)], two);
    expect(m.update.map((u) => u.id)).toEqual([1]);
    expect(m.insert.map((r) => r.title)).toEqual(["B"]);
  });
  it("finds items that only another sheet holds, and never drops them", () => {
    const m = mergePlan([ex(1, "Two Sum", "https://leetcode.com/problems/two-sum", false, "elsewhere"), ex(2, "Theirs", null, false, "elsewhere")], rows);
    expect(m.update.map((u) => u.id)).toEqual([1]);
    expect([m.archive, m.leave, m.remove]).toEqual([[], [], []]);
  });
  it("lets go of an open item that another sheet still holds, without removing it", () => {
    const m = mergePlan([ex(1, "Shared", null, false, "both"), ex(2, "Shared and done", null, true, "both")], rows);
    expect([m.archive, m.leave, m.remove]).toEqual([[2], [1], []]);
  });
  it("keeps items apart when two sheets use one name for different links", () => {
    const list = read("day,problem,link\n1,Introduction,https://x.org/graphs").rows;
    expect(mergePlan([ex(1, "Introduction", "https://x.org/trees", false, "elsewhere")], list).insert).toHaveLength(1);
    // In this sheet alone, a new link for the same name is a corrected link.
    expect(mergePlan([ex(1, "Introduction", "https://x.org/trees", false)], list).update.map((u) => u.id)).toEqual([1]);
    expect(mergePlan([ex(1, "Introduction", null, false, "elsewhere")], list).update.map((u) => u.id)).toEqual([1]);
  });
  it("prefers this sheet's own item when several share a name or a link", () => {
    const named = read("day,problem\n1,Introduction").rows;
    const linked = read("day,problem,link\n1,Renamed,https://x.org/a").rows;
    for (const own of [1, 2]) {
      const pair = (link: string | null) => [1, 2].map((id) => ex(id, "Introduction", link, false, id === own ? "here" : "elsewhere"));
      expect(mergePlan(pair(null), named)).toMatchObject({ update: [{ id: own }], remove: [] });
      expect(mergePlan(pair("https://x.org/a"), linked)).toMatchObject({ update: [{ id: own }], remove: [] });
    }
  });
});

describe("suggestName", () => {
  it("uses the plan column when the whole list agrees, then the file's name", () => {
    expect(suggestName(parseTable("plan,day,name\nspring,1,A\nspring,2,B"), "x.csv")).toBe("spring");
    expect(suggestName(parseTable("plan,day,name\nspring,1,A\nautumn,2,B"), "new_yr.csv")).toBe("new_yr");
    expect(suggestName(parseTable("day,name\n1,A"), "my.list.csv")).toBe("my.list");
    expect(suggestName(parseTable("day,name\n1,A"), null)).toBe("");
    expect(suggestName(parseTable(`plan,day,name\n${"x".repeat(80)},1,A`), null)).toHaveLength(60);
  });
});

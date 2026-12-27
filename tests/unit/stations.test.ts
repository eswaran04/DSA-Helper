import { expect, test } from "vitest";
import { stationsOf } from "@/lib/stations";

test("one stop per day, led by its main subject, without earlier work", () => {
  const item = (day: number, subject: "dsa" | "os", done: boolean) => ({ day, sprint: day > 1 ? 2 : 1, subject, done });
  expect(stationsOf([item(2, "os", true), item(2, "dsa", false), item(2, "dsa", true), item(0, "dsa", true), item(1, "os", true)], 2)).toEqual([
    { day: 1, sprint: 1, subjects: ["os"], done: true, here: false },
    { day: 2, sprint: 2, subjects: ["dsa", "os"], done: false, here: true },
  ]);
});

import type { Subject } from "./subjects";

export interface Station {
  day: number;
  sprint: number | null;
  /** Most of the day's work comes first. More than one makes an interchange. */
  subjects: Subject["key"][];
  done: boolean;
  here: boolean;
}

/** The subjects in a group of items, most common first. */
export function subjectsIn(items: { subject: Subject["key"] }[]): Subject["key"][] {
  const n = new Map<Subject["key"], number>();
  for (const i of items) n.set(i.subject, (n.get(i.subject) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

/** One stop per plan day, in order. Day 0 holds earlier work and is not on the route. */
export function stationsOf(items: { day: number; sprint: number | null; subject: Subject["key"]; done: boolean }[], here: number | null): Station[] {
  const days = new Map<number, typeof items>();
  for (const i of items) if (i.day > 0) days.set(i.day, [...(days.get(i.day) ?? []), i]);
  return [...days].sort(([a], [b]) => a - b).map(([day, list]) => ({
    day, sprint: list[0].sprint, subjects: subjectsIn(list), done: list.every((i) => i.done), here: day === here,
  }));
}

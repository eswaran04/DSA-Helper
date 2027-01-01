import Papa from "papaparse";
import { linkKey, titleKey } from "./keys";

export const FIELDS = ["day", "problem", "link", "topic", "difficulty", "hint", "subject", "sprint", "done"] as const;
export type Field = (typeof FIELDS)[number];
/** Column index for each field that was matched. */
export type Mapping = Partial<Record<Field, number>>;

export interface ImportRow {
  day: number;
  dayLabel: string;
  sort: number;
  title: string;
  link: string | null;
  topic: string | null;
  difficulty: string | null;
  hint: string | null;
  subject: string | null;
  sprint: number | null;
  /** Null when the list does not say. */
  doneBefore: boolean | null;
}

export interface RowNote {
  /** Row number as a spreadsheet shows it; the header is row 1. */
  row: number;
  message: string;
}

export interface ParsedRows {
  rows: ImportRow[];
  errors: RowNote[];
  repeats: RowNote[];
}

const NAMES: Record<Field, string[]> = {
  day: ["day", "dayno", "daynumber", "date", "d"],
  problem: ["problem", "problemname", "problemtitle", "question", "questionname", "title", "name", "sum", "sums"],
  link: ["link", "url", "problemlink", "questionlink", "leetcode", "leetcodelink", "href"],
  topic: ["topic", "topics", "pattern", "category", "tag", "tags", "section"],
  difficulty: ["difficulty", "level"],
  hint: ["hint", "hints"],
  subject: ["subject", "course"],
  sprint: ["sprint", "week", "phase"],
  done: ["done", "completed", "iscompleted"],
};

export function parseTable(text: string): { headers: string[]; rows: string[][] } {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, "").trimEnd(), { skipEmptyLines: false });
  const [headers = [], ...rows] = parsed.data;
  return { headers: headers.map((h) => h.trim()), rows };
}

export const SHEET_NAME_MAX = 60;

/** A name for a new sheet: what its plan column says when every row agrees, or the file's name. */
export function suggestName(table: { headers: string[]; rows: string[][] }, file: string | null): string {
  const at = table.headers.findIndex((h) => h.toLowerCase() === "plan");
  const plans = new Set(at < 0 ? [] : table.rows.filter((r) => r.some((c) => c.trim())).map((r) => (r[at] ?? "").trim()));
  const name = (plans.size === 1 ? [...plans][0] : "") || (file ?? "").replace(/\.[^.]+$/, "");
  return name.trim().slice(0, SHEET_NAME_MAX).trim();
}

export function guessMapping(headers: string[]): Mapping {
  const keys = headers.map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of FIELDS) {
    for (const name of NAMES[field]) {
      const i = keys.findIndex((k, at) => k === name && !used.has(at));
      if (i >= 0) {
        mapping[field] = i;
        used.add(i);
        break;
      }
    }
  }
  return mapping;
}

const DONE = new Set(["completed", "done", "yes", "true", "✓"]);
const isDone = (value: string) => DONE.has(value.trim().toLowerCase());

/**
 * Columns that look like someone's progress. A shared sheet has one per person,
 * named after them, so the app asks which one is yours.
 */
export function progressColumns(table: { headers: string[]; rows: string[][] }): number[] {
  return table.headers.map((_, i) => i).filter((i) => {
    const values = new Set(table.rows.map((r) => (r[i] ?? "").trim().toLowerCase()).filter(Boolean));
    return values.size > 0 && values.size <= 5 && [...values].some((v) => DONE.has(v));
  });
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

type DayValue = { kind: "number" | "date"; value: number };

function makeDate(y: number, m: number, d: number): DayValue | null {
  const year = y < 100 ? 2000 + y : y;
  const date = new Date(Date.UTC(year, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { kind: "date", value: date.getTime() };
}

function parseDay(raw: string): DayValue | null {
  const text = raw.trim();
  let m = /^(?:day|d)?\s*[-#:.]?\s*(\d{1,4})$/i.exec(text);
  if (m) return { kind: "number", value: Number(m[1]) };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (m) return makeDate(+m[1], +m[2], +m[3]);
  // Day before month, as dates are written in India.
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
  if (m) return makeDate(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s,-]+(\d{4}|\d{2})$/i.exec(text);
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    return month ? makeDate(+m[3], month, +m[1]) : null;
  }
  return null;
}

export function isHttpUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function buildRows(table: string[][], mapping: Mapping): ParsedRows {
  const errors: RowNote[] = [];
  const repeats: RowNote[] = [];
  const good: { row: number; day: DayValue; data: Omit<ImportRow, "day" | "dayLabel" | "sort"> }[] = [];
  let carried: DayValue | null = null;

  table.forEach((cells, i) => {
    const row = i + 2;
    const cell = (f: Field) => (mapping[f] === undefined ? "" : (cells[mapping[f]] ?? "").trim());
    if (cells.every((c) => !c.trim())) return;

    const rawDay = cell("day");
    if (rawDay) carried = parseDay(rawDay);
    const day = carried;
    const title = cell("problem");
    const link = cell("link");
    if (!title) return void errors.push({ row, message: "The problem name is missing." });
    if (!day) {
      return void errors.push({
        row,
        message: rawDay ? `"${rawDay}" is not a day number or a date.` : "The day is missing.",
      });
    }
    if (link && !isHttpUrl(link)) {
      return void errors.push({ row, message: "The link must start with http:// or https://." });
    }
    good.push({
      row, day,
      data: {
        title, link: link || null, topic: cell("topic") || null,
        difficulty: cell("difficulty") || null, hint: cell("hint") || null,
        subject: cell("subject") || null,
        sprint: Number(/\d{1,4}/.exec(cell("sprint"))?.[0] ?? 0) || null,
        doneBefore: mapping.done === undefined ? null : isDone(cell("done")),
      },
    });
  });

  // Numbers and dates cannot be put in one order, so keep whichever is more common.
  const dates = good.filter((g) => g.day.kind === "date").length;
  const kind = dates > good.length - dates ? "date" : "number";
  const seen = new Map<string, number>();
  const kept = good.filter((g) => {
    if (g.day.kind !== kind) {
      errors.push({ row: g.row, message: `This row uses a ${g.day.kind}, but most of the list uses ${kind}s.` });
      return false;
    }
    const keys = [titleKey(g.data.title), ...(g.data.link ? [linkKey(g.data.link)] : [])];
    const first = keys.map((k) => seen.get(k)).find((r) => r !== undefined);
    if (first !== undefined) {
      repeats.push({ row: g.row, message: `"${g.data.title}" is already in row ${first}.` });
      return false;
    }
    keys.forEach((k) => seen.set(k, g.row));
    return true;
  });

  const order = [...new Set(kept.map((g) => g.day.value))].sort((a, b) => a - b);
  const rows = kept
    .map((g, i) => {
      const day = order.indexOf(g.day.value) + 1;
      // Dates only set the order. Showing one would make a shifted plan look late.
      return { ...g.data, day, dayLabel: `Day ${kind === "number" ? g.day.value : day}`, sort: i };
    })
    .sort((a, b) => a.day - b.day || a.sort - b.sort);
  return { rows, errors: errors.sort((a, b) => a.row - b.row), repeats };
}

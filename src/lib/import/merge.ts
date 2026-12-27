import { linkKey, titleKey } from "./keys";
import type { ImportRow } from "./parse";

export interface StoredProblem {
  id: number;
  title: string;
  link: string | null;
  attempted: boolean;
}

export interface Merge {
  insert: ImportRow[];
  update: { id: number; row: ImportRow }[];
  /** Attempted problems missing from the new list. Kept, outside the plan. */
  archive: number[];
  /** Unattempted problems missing from the new list. */
  remove: number[];
}

export function mergePlan(existing: StoredProblem[], rows: ImportRow[]): Merge {
  const byLink = new Map<string, StoredProblem>();
  const byTitle = new Map<string, StoredProblem>();
  for (const p of existing) {
    if (p.link) byLink.set(linkKey(p.link), p);
    byTitle.set(titleKey(p.title), p);
  }

  const matched = new Map<ImportRow, number>();
  const taken = new Set<number>();
  const claim = (row: ImportRow, p: StoredProblem | undefined) => {
    if (!p || taken.has(p.id) || matched.has(row)) return;
    matched.set(row, p.id);
    taken.add(p.id);
  };
  // All link matches first, so a title match cannot take a problem that a link identifies.
  for (const row of rows) if (row.link) claim(row, byLink.get(linkKey(row.link)));
  for (const row of rows) claim(row, byTitle.get(titleKey(row.title)));

  const left = existing.filter((p) => !taken.has(p.id));
  return {
    insert: rows.filter((r) => !matched.has(r)),
    update: rows.filter((r) => matched.has(r)).map((row) => ({ id: matched.get(row)!, row })),
    archive: left.filter((p) => p.attempted).map((p) => p.id),
    remove: left.filter((p) => !p.attempted).map((p) => p.id),
  };
}

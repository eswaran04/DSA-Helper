import { linkKey, titleKey } from "./keys";
import type { ImportRow } from "./parse";

export interface StoredProblem {
  id: number;
  title: string;
  link: string | null;
  /** Has results, was done before or has a board, so it is never deleted. */
  keep: boolean;
  /** In the sheet being imported into. */
  here: boolean;
  /** In another of the person's sheets. */
  elsewhere: boolean;
}

export interface Merge {
  insert: ImportRow[];
  update: { id: number; row: ImportRow }[];
  /** Items missing from the new list that have to be kept. They leave the sheet, and their results and boards stay. */
  archive: number[];
  /** Open items missing from the new list that another sheet still holds. */
  leave: number[];
  /** Open items missing from the new list that no other sheet holds. */
  remove: number[];
}

/** Matches a list with everything the person has. Only items in the sheet itself can be dropped. */
export function mergePlan(existing: StoredProblem[], rows: ImportRow[]): Merge {
  const byLink = new Map<string, StoredProblem[]>();
  const byTitle = new Map<string, StoredProblem[]>();
  const add = (map: Map<string, StoredProblem[]>, key: string, p: StoredProblem) => map.set(key, [...(map.get(key) ?? []), p]);
  // Two sheets can hold different items with one name, so this sheet's own come first.
  for (const p of [...existing].sort((a, b) => Number(b.here) - Number(a.here) || a.id - b.id)) {
    if (p.link) add(byLink, linkKey(p.link), p);
    add(byTitle, titleKey(p.title), p);
  }

  const matched = new Map<ImportRow, number>();
  const taken = new Set<number>();
  const claim = (row: ImportRow, options: StoredProblem[] = []) => {
    const p = matched.has(row) ? undefined : options.find((o) => !taken.has(o.id));
    if (!p) return;
    matched.set(row, p.id);
    taken.add(p.id);
  };
  // All link matches first, so a title match cannot take a problem that a link identifies.
  for (const row of rows) if (row.link) claim(row, byLink.get(linkKey(row.link)));
  // One name with two links is a corrected link here, but a different item when another sheet holds it.
  for (const row of rows) claim(row, byTitle.get(titleKey(row.title))?.filter((p) => !row.link || !p.link || !p.elsewhere));

  const left = existing.filter((p) => p.here && !taken.has(p.id));
  const ids = (list: StoredProblem[]) => list.map((p) => p.id);
  return {
    insert: rows.filter((r) => !matched.has(r)),
    update: rows.filter((r) => matched.has(r)).map((row) => ({ id: matched.get(row)!, row })),
    archive: ids(left.filter((p) => p.keep)),
    leave: ids(left.filter((p) => !p.keep && p.elsewhere)),
    remove: ids(left.filter((p) => !p.keep && !p.elsewhere)),
  };
}

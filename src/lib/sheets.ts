import type { Item, Placement, Problem } from "@/db/store";
import { inPlanOrder } from "./game/schedule";

interface Library {
  items: Item[];
  placements: Placement[];
}

/** One sheet's items, each in the place that sheet gives it. */
export function problemsIn({ items, placements }: Library, sheet: number | null): Problem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return placements.filter((p) => p.sheetId === sheet && byId.has(p.problemId))
    .map(({ problemId, day, dayLabel, sort, sprint }) => ({ ...byId.get(problemId)!, day, dayLabel, sort, sprint }))
    .sort(inPlanOrder);
}

/** Items that no sheet holds any more. The screens call them "Earlier". */
export function unplaced({ items, placements }: Library): Item[] {
  const placed = new Set(placements.map((p) => p.problemId));
  return items.filter((i) => !placed.has(i.id));
}

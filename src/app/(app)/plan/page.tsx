import { ImportPanel } from "@/components/ImportPanel";
import { PlanList, type PlanDay } from "@/components/PlanList";
import { SheetPicker } from "@/components/SheetPicker";
import type { Item } from "@/db/store";
import { getOverview } from "@/lib/data";
import { plural } from "@/lib/format";
import { subjectsOf } from "@/lib/overview";
import { problemsIn, unplaced } from "@/lib/sheets";
import { isLesson, subjectOf } from "@/lib/subjects";

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ sheet?: string | string[] }> }) {
  const wanted = Number((await searchParams).sheet);
  const { data, o } = await getOverview();
  // Only the person's own sheets are looked through, so any other ID opens the active one.
  const open = o.sheets.find((s) => s.id === wanted) ?? o.sheets.find((s) => s.active);

  const drawn = new Set(data.boards);
  const show = (p: Item, day: number) => ({
    id: p.id, day, title: p.title, link: p.link, topic: p.topic, difficulty: p.difficulty, hint: p.hint,
    done: o.done.has(p.id), doneBefore: p.doneBefore, subject: subjectOf(p.subject).key, subjectName: subjectOf(p.subject).name, lesson: isLesson(p.link), board: drawn.has(p.id),
  });
  const problems = open ? problemsIn(data, open.id) : [];
  const days = new Map<number, PlanDay>();
  for (const p of problems) {
    const d = days.get(p.day) ?? { day: p.day, label: p.dayLabel, sprint: p.sprint, items: [] };
    d.items.push(show(p, p.day));
    days.set(p.day, d);
  }
  const earlier = unplaced(data);
  if (earlier.length > 0) days.set(0, { day: 0, label: "Earlier", sprint: null, items: earlier.map((p) => show(p, 0)) });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="title">Plan</h1>
        {open && <p className="mt-2 text-muted">{open.done} of {plural(open.total, "item")} done. Missed days move the plan forward, so you are never behind.</p>}
      </header>
      {open && <SheetPicker key={`picker-${open.id}`} sheets={o.sheets} open={open} />}
      {days.size > 0 && (
        <PlanList key={open?.id ?? "none"} sheet={open?.id ?? null} days={[...days.values()]} subjects={subjectsOf(problems, o.done)}
          currentDay={open?.active && o.plan.state === "active" ? o.plan.day : null} />
      )}
      <ImportPanel key={open ? "filled" : "empty"} startOpen={!open} sheets={o.sheets.map(({ id, name }) => ({ id, name }))} />
    </div>
  );
}

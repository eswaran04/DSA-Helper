import { ImportPanel } from "@/components/ImportPanel";
import { PlanList, type PlanDay } from "@/components/PlanList";
import { getOverview } from "@/lib/data";
import { plural } from "@/lib/format";

export default async function PlanPage() {
  const { data, o } = await getOverview();
  const days = new Map<number, PlanDay>();
  for (const p of data.problems) {
    const d = days.get(p.day) ?? { day: p.day, label: p.dayLabel, items: [] };
    d.items.push({
      id: p.id, day: p.day, title: p.title, link: p.link, topic: p.topic,
      difficulty: p.difficulty, hint: p.hint, done: o.attempted.has(p.id),
    });
    days.set(p.day, d);
  }
  const total = data.problems.length;
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Plan</h1>
        {total > 0 && <p className="mt-1 text-muted">{o.attempted.size} of {plural(total, "problem")} done. Missed days move the plan forward, so you are never behind.</p>}
      </header>
      <ImportPanel key={total === 0 ? "empty" : "filled"} startOpen={total === 0} />
      {total > 0 && <PlanList days={[...days.values()]} currentDay={o.plan.state === "active" ? o.plan.day : null} />}
    </div>
  );
}

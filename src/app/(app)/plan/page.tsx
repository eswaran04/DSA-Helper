import { ImportPanel } from "@/components/ImportPanel";
import { PlanList, type PlanDay } from "@/components/PlanList";
import { getOverview } from "@/lib/data";
import { plural } from "@/lib/format";
import { isLesson, subjectOf } from "@/lib/subjects";

export default async function PlanPage() {
  const { data, o } = await getOverview();
  const days = new Map<number, PlanDay>();
  for (const p of data.problems) {
    const d = days.get(p.day) ?? { day: p.day, label: p.dayLabel, sprint: p.sprint, items: [] };
    d.items.push({
      id: p.id, day: p.day, title: p.title, link: p.link, topic: p.topic, difficulty: p.difficulty, hint: p.hint,
      done: o.done.has(p.id), doneBefore: p.doneBefore, subject: subjectOf(p.subject).key, subjectName: subjectOf(p.subject).name, lesson: isLesson(p.link),
    });
    days.set(p.day, d);
  }
  const total = data.problems.length;
  return (
    <div className="space-y-6">
      <header>
        <h1 className="title">Plan</h1>
        {total > 0 && <p className="mt-2 text-muted">{o.done.size} of {plural(total, "item")} done. Missed days move the plan forward, so you are never behind.</p>}
      </header>
      {total > 0 && <PlanList days={[...days.values()]} currentDay={o.plan.state === "active" ? o.plan.day : null} subjects={o.subjects} />}
      <ImportPanel key={total === 0 ? "empty" : "filled"} startOpen={total === 0} />
    </div>
  );
}

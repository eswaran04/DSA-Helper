import Link from "next/link";
import { ConfidenceLine, YearMap, type HeatDay } from "@/components/Charts";
import { dayState, Flower, STATE_NAME } from "@/components/Garland";
import { addDays, diffDays, isoWeekStart } from "@/lib/game/studyDay";
import { getOverview } from "@/lib/data";
import { duration, plural, shortDate } from "@/lib/format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function ProgressPage() {
  const { data, o } = await getOverview();
  const { streak, xp } = o;
  const year = (o.daysToStart > 0 ? o.startDate : o.today).slice(0, 4);
  const jan1 = `${year}-01-01`;
  const frozen = new Set(streak.frozenDates);
  const kept = [...o.days].filter(([, d]) => d.kept).map(([date]) => date).sort();

  const count = diffDays(jan1, `${Number(year) + 1}-01-01`);
  const heat: HeatDay[] = Array.from({ length: count }, (_, i) => {
    const date = addDays(jan1, i);
    const d = o.days.get(date);
    const state = date > o.today ? "future" : dayState(date, o.today, o.days, frozen, kept[0] ?? null);
    const work = d ? [d.minutes ? duration(d.minutes) : "", d.attempts ? plural(d.attempts, "problem") : ""].filter(Boolean).join(", ") : "";
    return { date, state, label: shortDate(date), detail: state === "future" ? "still to come" : [STATE_NAME[state], work].filter(Boolean).join(", ") };
  });
  const months = MONTHS.map((name, m) => ({ name, index: diffDays(jan1, `${year}-${String(m + 1).padStart(2, "0")}-01`) }));

  const weeks = new Map<string, number[]>();
  for (const a of data.attempts) {
    const w = isoWeekStart(a.studyDate);
    weeks.set(w, [...(weeks.get(w) ?? []), a.confidence]);
  }
  const points = [...weeks].sort(([a], [b]) => a.localeCompare(b))
    .map(([w, list]) => ({ label: shortDate(w), value: list.reduce((s, n) => s + n, 0) / list.length, count: list.length }));
  const minutes = data.sessions.reduce((s, x) => s + x.minutes, 0);
  const stats = [
    [plural(streak.totalDays, "day"), "shown up in total"],
    [plural(streak.best, "day"), "longest streak"],
    [plural(o.attempted.size, "problem"), "worked on"],
    [duration(minutes), "studied"],
  ];

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-2xl font-semibold">Progress</h1>
        <p className="text-muted">Level {o.level.level} · {xp.total.toLocaleString("en-IN")} XP</p>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {stats.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-muted">{label}</dt><dd className="font-display text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="card">
        <h2 className="text-lg font-semibold">Once stuck, now solved</h2>
        {xp.comebacks.length === 0 ? (
          <p className="mt-1 text-muted">Problems that beat you once and lose the second time collect here.{o.reviewsWaiting > 0 ? ` ${plural(o.reviewsWaiting, "problem")} lined up for another try.` : ""}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {[...xp.comebacks].reverse().map((c) => (
              <li key={c.problemId} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span className="font-medium">{o.byId.get(c.problemId)?.title}</span>
                <span className="text-sm text-muted">Stuck {shortDate(c.stuckOn)}, solved alone {shortDate(c.solvedOn)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="mb-3 text-lg font-semibold">Your {year}</h2>
        <YearMap days={heat} months={months} firstWeekday={diffDays(isoWeekStart(jan1), jan1)} />
      </section>

      {points.length > 0 && (
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">Confidence by week</h2>
          <ConfidenceLine points={points} />
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-2 text-muted">Show the numbers</summary>
            <table className="w-full max-w-sm text-left">
              <thead className="text-muted"><tr><th className="py-1 font-medium">Week of</th><th className="font-medium">Average</th><th className="font-medium">Results</th></tr></thead>
              <tbody className="tabular-nums">{points.map((p) => <tr key={p.label} className="border-t border-line"><td className="py-1">{p.label}</td><td>{p.value.toFixed(1)}</td><td>{p.count}</td></tr>)}</tbody>
            </table>
          </details>
        </section>
      )}

      <section className="card">
        <h2 className="text-lg font-semibold">Topics</h2>
        {o.topics.length === 0 ? <p className="mt-1 text-muted"><Link href="/plan" className="underline underline-offset-4">Import your list</Link> to see your topics.</p> : (
          <ul className="mt-3 space-y-3">
            {o.topics.map((t) => (
              <li key={t.name}>
                <div className="flex justify-between gap-3 text-sm"><span>{t.name}</span><span className="text-muted tabular-nums">{t.done} of {t.total}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-pine-soft"><div className="h-full rounded-r bg-pine" style={{ width: `${(t.done / t.total) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="text-lg font-semibold">This week</h2>
        <p className="mt-1">{o.challenge.name}. {o.challenge.won ? "Done!" : <span className="text-muted tabular-nums">{o.challenge.progress} of {o.challenge.target}</span>}</p>
      </section>

      <section className="card">
        <h2 className="text-lg font-semibold">Badges</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {o.badges.map((b) => (
            <li key={b.id} className="flex items-center gap-3">
              <svg viewBox="-15 -15 30 30" className="size-11 shrink-0" aria-hidden="true"><Flower state={b.earned ? "full" : "missed"} /></svg>
              <div>
                <p className={b.earned ? "font-medium" : "text-muted"}>{b.name}{b.earned && <span className="sr-only"> (earned)</span>}</p>
                <p className="text-sm text-muted">{b.how}{!b.earned && b.target > 1 ? ` (${b.progress} of ${b.target})` : ""}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

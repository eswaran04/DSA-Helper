import Link from "next/link";
import { ConfidenceLine, YearMap, type HeatDay } from "@/components/Charts";
import { dayState, STATE_NAME } from "@/components/Fortnight";
import { SubjectSign } from "@/components/Subject";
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
    const work = d ? [d.minutes ? duration(d.minutes) : "", d.attempts ? plural(d.attempts, "item") : ""].filter(Boolean).join(", ") : "";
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
    [`${o.done.size} of ${data.problems.length}`, "items done"],
    [duration(minutes), "studied"],
  ];

  const topics = [...o.topics].sort((a, b) => b.total - a.total);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="title">Progress</h1>
        <p className="font-semibold">Level {o.level.level} · {xp.total.toLocaleString("en-IN")} XP</p>
      </header>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([value, label]) => (
          <div key={label} className="card flex flex-col-reverse justify-end p-4 sm:p-5">
            <dt className="text-sm text-muted">{label}</dt><dd className="text-2xl font-extrabold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="card">
        <h2 className="h2">Your lines</h2>
        {o.subjects.length === 0 ? <p className="mt-1 text-muted"><Link href="/plan" className="link">Import your list</Link> to see your subjects.</p> : (
          <ul className="mt-5 space-y-5">
            {o.subjects.map(({ subject, done, total }) => (
              <li key={subject.name} data-subject={subject.key} className="flex items-center gap-4">
                <SubjectSign of={subject.key} className="size-11 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3"><span className="font-semibold">{subject.name}</span><span className="text-sm text-muted tabular-nums">{done} of {total}</span></div>
                  <div className="relative mt-2 mr-2 h-2 rounded-full bg-mark-soft">
                    <div className="h-full rounded-full bg-mark" style={{ width: `${(done / total) * 100}%` }} />
                    <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-mark bg-surface" style={{ left: `${(done / total) * 100}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Once stuck, now solved</h2>
          {xp.comebacks.length === 0 ? (
            <p className="mt-1 text-muted">What beats you once and loses the second time collects here.{o.reviewsWaiting > 0 ? ` ${plural(o.reviewsWaiting, "item")} lined up for another try.` : ""}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {[...xp.comebacks].reverse().map((c) => (
                <li key={c.problemId} className="py-3">
                  <span className="block font-semibold">{o.byId.get(c.problemId)?.title}</span>
                  <span className="text-sm text-muted">Stuck {shortDate(c.stuckOn)}, without help {shortDate(c.solvedOn)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="h2">This week</h2>
          <p className="mt-1">{o.challenge.name}. {o.challenge.won ? "Done!" : <span className="text-muted tabular-nums">{o.challenge.progress} of {o.challenge.target}</span>}</p>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-gold-soft"><div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(1, o.challenge.progress / o.challenge.target) * 100}%` }} /></div>
        </section>
      </div>

      <section className="card">
        <h2 className="h2 mb-4">Your {year}</h2>
        <YearMap days={heat} months={months} firstWeekday={diffDays(isoWeekStart(jan1), jan1)} />
      </section>

      {points.length > 0 && (
        <section className="card">
          <h2 className="h2 mb-4">Confidence by week</h2>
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

      {topics.length > 0 && (
        <section className="card">
          <h2 className="h2">Topics</h2>
          <ul className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2">
            {topics.map((t) => (
              <li key={t.name}>
                <div className="flex justify-between gap-3 text-sm"><span className="font-medium">{t.name}</span><span className="text-muted tabular-nums">{t.done} of {t.total}</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-mark-soft"><div className="h-full rounded-full bg-mark" style={{ width: `${(t.done / t.total) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="h2">Badges</h2>
        <ul className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {o.badges.map((b) => (
            <li key={b.id} className="flex items-center gap-4">
              <svg viewBox="0 0 48 48" className="size-14 shrink-0" aria-hidden="true">
                <circle cx="24" cy="24" r="17" className={`fill-none ${b.earned ? "stroke-gold" : "stroke-line"}`} strokeWidth="7" />
                <rect x="2" y="18.5" width="44" height="11" rx="2" className={b.earned ? "fill-ink" : "fill-line"} />
                {b.earned ? <path d="m19 24 3.5 3.5 7-7" className="fill-none stroke-surface" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  : b.target > 1 && <rect x="2" y="18.5" width={(44 * b.progress) / b.target} height="11" rx="2" className="fill-gold" />}
              </svg>
              <div>
                <p className={`font-bold ${b.earned ? "" : "text-muted"}`}>{b.name}{b.earned && <span className="sr-only"> (earned)</span>}</p>
                <p className="text-sm text-muted">{b.how}{!b.earned && b.target > 1 ? ` (${b.progress} of ${b.target})` : ""}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

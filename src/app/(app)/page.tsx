import Link from "next/link";
import { Fortnight } from "@/components/Fortnight";
import { ItemCard } from "@/components/ItemCard";
import { RouteMap } from "@/components/RouteMap";
import { SlotPicker } from "@/components/SlotPicker";
import { SprintStrip } from "@/components/SprintStrip";
import { SubjectIcon } from "@/components/Subject";
import { TimerCard } from "@/components/TimerCard";
import { getSlot, listSubscriptions, type Item, type Problem } from "@/db/store";
import { getOverview } from "@/lib/data";
import { isStale } from "@/lib/game/session";
import { longDate, plural, shortDate } from "@/lib/format";
import { subjectsOf } from "@/lib/overview";
import { stationsOf } from "@/lib/stations";
import { isLesson, subjectOf, topicsOf } from "@/lib/subjects";

const BIG_DAY = 6;

/** An item, with its place when the active sheet holds it. */
type Shown = Item & Partial<Problem>;

function Panel({ subject, children }: { subject: string; children: React.ReactNode }) {
  return <section data-subject={subject} className="on-fill panel p-6 sm:p-9">{children}</section>;
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ more?: string }> }) {
  const keepGoing = (await searchParams).more === "1";
  const { db, user, now, data, o } = await getOverview(keepGoing);
  const [slot, subs] = await Promise.all([getSlot(db, user.id, o.today), listSubscriptions(db, user.id)]);
  const stale = data.active !== null && isStale(data.active, now);
  const active = stale ? null : data.active;
  const { streak, plan } = o;
  const hasPlan = plan.state !== "empty";
  const todays = new Map(data.attempts.filter((a) => a.studyDate === o.today).map((a) => [a.problemId, a]));
  const drawn = new Set(data.boards);
  const planIds = new Set(plan.problems.map((p) => p.id));
  const others = [...todays.keys()].filter((id) => !planIds.has(id)).map((id) => o.byId.get(id)!);
  const firstOpen = plan.state === "active" ? plan.problems.find((p) => !p.doneToday) : undefined;
  const focus = active?.focusProblemId ? o.byId.get(active.focusProblemId) : undefined;
  // An item ticked off in Plan while the timer runs is finished, unless it has come back for a review.
  const focused = focus?.doneBefore && !data.attempts.some((a) => a.problemId === focus.id) ? undefined : focus;
  // What the coloured panel is about: the item being worked on, or the next one up.
  const current: Shown | undefined = focused ?? firstOpen;
  const comebacks = o.xp.comebacks.filter((c) => c.solvedOn === o.today);
  const todayXp = o.xp.byDay.get(o.today) ?? 0;
  const review = o.review && !todays.has(o.review.id) ? o.review : null;
  const reviewNote = review && `You last tried this on ${shortDate(data.attempts.findLast((a) => a.problemId === review.id)!.studyDate)}.`;

  const lead: Shown | undefined = current ?? plan.problems[0] ?? data.problems[0];
  const subject = subjectOf(lead?.subject ?? null);
  const sheetDay = data.problems.filter((p) => p.day === plan.day);
  const left = sheetDay.filter((p) => !o.done.has(p.id)).length;
  const stations = stationsOf(data.problems.map((p) => ({ day: p.day, sprint: p.sprint, subject: subjectOf(p.subject).key, done: o.done.has(p.id) })), plan.day);
  // A review can come from an older sprint, so the strip follows the plan and not the panel.
  const sprint = sheetDay[0]?.sprint ?? null;
  const strip = sprint === null ? [] : stations.filter((s) => s.sprint === sprint);
  // With nothing left to show, the panel is about the whole plan and has no place on it.
  const at: Shown | undefined = current ?? plan.problems[0];
  const sheet = o.sheets.find((s) => s.active);
  const another = o.sheets.some((s) => !s.active && s.done < s.total);
  const place = at && (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
      <span className="inline-flex items-center gap-2"><SubjectIcon of={subject.key} className="size-6" />{subject.name}</span>
      <span className="min-w-0 wrap-anywhere">{at.dayLabel && [o.sheets.length > 1 && sheet?.name, at.sprint && `Sprint ${at.sprint}`, at.dayLabel].filter(Boolean).join(", ")}</span>
    </p>
  );

  const card = (p: Shown, note?: string | null, hero = false) => (
    <ItemCard
      key={p.id}
      item={{ id: p.id, title: p.title, link: p.link, topics: topicsOf(p.topic), difficulty: p.difficulty, hint: p.hint, subject: subjectOf(p.subject), lesson: isLesson(p.link), board: drawn.has(p.id) }}
      serverNow={now.getTime()}
      focusedSince={active?.focusProblemId === p.id ? (active.focusStartedAt?.getTime() ?? null) : null}
      done={todays.get(p.id) ?? null}
      note={note ?? undefined}
      running={active !== null}
      hero={hero}
    />
  );

  if (o.daysToStart > 0) {
    const steps = [
      { done: hasPlan, text: "Import your list", href: "/plan" },
      { done: subs.length > 0, text: "Turn on reminders on your phone", href: "/settings" },
    ];
    return (
      <div className="space-y-6">
        <h1 className="title">{longDate(o.today)}</h1>
        <Panel subject={subject.key}>
          <div className="grid gap-8 lg:grid-cols-2 lg:items-end">
            <div>
              <p className="text-8xl leading-none font-extrabold tracking-tighter tabular-nums sm:text-9xl">{o.daysToStart}</p>
              <p className="mt-2 text-2xl font-bold">{o.daysToStart === 1 ? "day to go" : "days to go"}</p>
              <p className="mt-2">You set off on {longDate(o.startDate)}. Want to begin sooner? Move the start date in <Link href="/settings" className="font-semibold underline underline-offset-4">Settings</Link>.</p>
            </div>
            <ul className="space-y-2">
              {steps.map((s) => (
                <li key={s.href}>
                  <Link href={s.href} className="flex min-h-14 items-center gap-3 well rounded-2xl px-4 font-semibold hover:bg-black/35">
                    <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-white ${s.done ? "bg-white text-[#131416]" : ""}`}>{s.done ? "✓" : ""}</span>
                    <span>{s.text}{s.done && ", done"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
        {stations.length > 1 && (
          <section className="card">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 className="h2">Your route</h2>
              <p className="text-sm text-muted">{sheet?.done} of {plural(data.problems.length, "item")} done, {plural(stations.length, "stop")}</p>
            </div>
            <Link href="/plan" aria-label="Open your plan" className="mt-4 block rounded-2xl"><RouteMap stations={stations} /></Link>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
              {subjectsOf(data.problems, o.done).map(({ subject: s }) => <li key={s.name} data-subject={s.key} className="flex items-center gap-2"><span aria-hidden="true" className="h-1.5 w-6 rounded-full bg-mark" />{s.name}</li>)}
            </ul>
          </section>
        )}
        {firstOpen && (
          <section className="card">
            <h2 className="h2">First up: {firstOpen.dayLabel}</h2>
            <ul className="mt-3 space-y-1">{plan.problems.map((p) => <li key={p.id} className="font-medium">{p.title}<span className="text-sm font-normal text-muted"> · {isLesson(p.link) ? "Lesson" : "Problem"}</span></li>)}</ul>
          </section>
        )}
      </div>
    );
  }

  const rest = plan.problems.filter((p) => p.id !== current?.id);
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <h1 className="title">{longDate(o.today)}</h1>
        <dl className="flex gap-6">
          {[
            [streak.current, "day streak"],
            [streak.totalDays, streak.totalDays === 1 ? "day shown up" : "days shown up"],
            [streak.freezes, streak.freezes === 1 ? "freeze left" : "freezes left"],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-3xl leading-none font-extrabold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      {streak.current === 0 && streak.totalDays > 0 && (
        <p className="rounded-2xl border border-(--edge) bg-gold-soft p-4">Welcome back. Your {plural(streak.totalDays, "day")} still {streak.totalDays === 1 ? "counts" : "count"}, and nothing has piled up. Today earns 30 bonus XP.</p>
      )}
      {comebacks.map((c) => (
        <p key={c.problemId} className="rounded-2xl border border-(--edge) bg-gold-soft p-4"><strong>{o.byId.get(c.problemId)?.title}</strong> had you stuck on {shortDate(c.stuckOn)}. Today you did it without help.</p>
      ))}

      <Panel subject={subject.key}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0 space-y-5">
            {place}
            {current ? card(current, current.id === review?.id ? reviewNote : null, true) : (
              <div>
                <h2 className="text-3xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl">
                  {plan.state === "allDone" ? "You finished the whole plan" : plan.state === "setDone" ? `${plan.problems[0].dayLabel} is done` : "Your plan is empty"}
                </h2>
                <p className="mt-3 max-w-md text-lg">
                  {plan.state === "allDone" ? "End of the line. Reviews still appear here, and you can add more in Plan."
                    : plan.state === "setDone" ? "You can stop here. The next stop waits for tomorrow."
                    : "Import your day-by-day list and today's work appears here."}
                </p>
                {plan.state === "setDone" && <Link href="/?more=1" className="btn btn-glass mt-5">Keep going</Link>}
                {plan.state === "allDone" && another && <Link href="/plan" className="btn btn-glass mt-5">Switch to another sheet</Link>}
                {!hasPlan && <Link href="/plan" className="btn btn-glass mt-5">Import your list</Link>}
              </div>
            )}
          </div>
          <TimerCard
            key={data.active?.id ?? "idle"}
            staleDate={stale ? data.active!.studyDate : null}
            startedAt={data.active?.startedAt.getTime() ?? null}
            serverNow={now.getTime()}
            savedMinutes={o.days.get(o.today)?.minutes ?? 0}
            firstProblemId={firstOpen?.id ?? null}
            kept={streak.todayKept}
          />
        </div>
        {strip.length > 1 && <div className="mt-8"><SprintStrip label={`Sprint ${sprint}`} days={strip} /></div>}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-6">
          {review && review.id !== current?.id && (
            <section className="card">
              <h2 className="h2 mb-4">One to try again</h2>
              {card(review, reviewNote)}
            </section>
          )}
          {rest.length > 0 && (
            <section className="card">
              <div className="mb-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="h2">{plan.state === "active" ? `Also on ${plan.problems[0].dayLabel}` : plan.problems[0].dayLabel}</h2>
                  <p className="text-sm text-muted tabular-nums">{sheetDay.length - left} of {sheetDay.length} done</p>
                </div>
                {left > BIG_DAY && <p className="mt-1 text-sm text-muted">This one is big for an hour. Spread it over as many days as you need. It waits for you.</p>}
              </div>
              {rest.map((p) => card(p))}
            </section>
          )}
          {others.length > 0 && (
            <section className="card">
              <h2 className="h2 mb-4">Also done today</h2>
              {others.map((p) => card(p))}
            </section>
          )}
        </div>
        <aside className="space-y-6">
          {hasPlan && !active && !streak.todayKept && <SlotPicker slot={slot} hasReminders={subs.length > 0} />}
          <section className="card">
            <h2 className="h2 mb-4">Last two weeks</h2>
            <Fortnight days={o.days} streak={streak} today={o.today} />
          </section>
          <section className="card">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="h2">Level {o.level.level}</h2>
              {todayXp > 0 && <p className="text-sm font-semibold tabular-nums">+{todayXp} XP today</p>}
            </div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-gold-soft"><div className="h-full rounded-full bg-gold transition-[width] duration-700" style={{ width: `${(o.level.into / o.level.need) * 100}%` }} /></div>
            <p className="mt-2 text-sm text-muted tabular-nums">{o.level.need - o.level.into} XP to level {o.level.level + 1}</p>
            <p className="mt-4 border-t border-line pt-4 text-sm"><span className="font-semibold">This week:</span> {o.challenge.name}. {o.challenge.won ? "Done!" : <span className="tabular-nums">{o.challenge.progress} of {o.challenge.target}.</span>}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

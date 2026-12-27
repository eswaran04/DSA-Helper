import Link from "next/link";
import { Garland } from "@/components/Garland";
import { ProblemCard } from "@/components/ProblemCard";
import { SlotPicker } from "@/components/SlotPicker";
import { TimerCard } from "@/components/TimerCard";
import { getSlot, listSubscriptions, type Problem } from "@/db/store";
import { getOverview } from "@/lib/data";
import { isStale } from "@/lib/game/session";
import { longDate, plural, shortDate } from "@/lib/format";

function Setup({ hasPlan, hasReminders, daysToStart, startDate }: { hasPlan: boolean; hasReminders: boolean; daysToStart: number; startDate: string }) {
  const steps = [
    { done: hasPlan, text: "Import your problem list", href: "/plan" },
    { done: hasReminders, text: "Turn on reminders on your phone", href: "/settings" },
  ];
  return (
    <section className="card">
      <p className="font-display text-4xl font-semibold">{plural(daysToStart, "day")} to go</p>
      <p className="mt-1 text-muted">You start on {longDate(startDate)}. Two things make day one easy:</p>
      <ul className="mt-4 space-y-2">
        {steps.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 hover:bg-bg">
              <span aria-hidden="true" className={`flex size-6 items-center justify-center rounded-full border-2 text-sm ${s.done ? "border-pine bg-pine text-on-pine" : "border-line"}`}>{s.done ? "✓" : ""}</span>
              <span>{s.text}{s.done && <span className="text-muted">, done</span>}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">Want to begin sooner? Move the start date in <Link href="/settings" className="underline underline-offset-4">Settings</Link>.</p>
    </section>
  );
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
  const planIds = new Set(plan.problems.map((p) => p.id));
  const others = [...todays.keys()].filter((id) => !planIds.has(id)).map((id) => o.byId.get(id)!);
  const firstOpen = plan.state === "active" ? plan.problems.find((p) => !p.doneToday) : undefined;
  const comebacks = o.xp.comebacks.filter((c) => c.solvedOn === o.today);
  const todayXp = o.xp.byDay.get(o.today) ?? 0;

  const card = (p: Problem, note?: string) => (
    <ProblemCard
      key={p.id}
      problem={{ id: p.id, title: p.title, link: p.link, topic: p.topic, difficulty: p.difficulty, hint: p.hint }}
      serverNow={now.getTime()}
      focusedSince={active?.focusProblemId === p.id ? (active.focusStartedAt?.getTime() ?? null) : null}
      done={todays.get(p.id) ?? null}
      note={note}
    />
  );

  if (o.daysToStart > 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">{longDate(o.today)}</h1>
        <Setup hasPlan={hasPlan} hasReminders={subs.length > 0} daysToStart={o.daysToStart} startDate={o.startDate} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">{longDate(o.today)}</h1>
        <div className="mt-3"><Garland days={o.days} streak={streak} today={o.today} /></div>
        <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
          {[
            [streak.totalDays, streak.totalDays === 1 ? "day shown up" : "days shown up"],
            [streak.current, "day streak"],
            [streak.freezes, streak.freezes === 1 ? "freeze left" : "freezes left"],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-display text-3xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      {streak.current === 0 && streak.totalDays > 0 && (
        <p className="rounded-xl bg-marigold-soft p-4">Welcome back. Your {plural(streak.totalDays, "day")} still {streak.totalDays === 1 ? "counts" : "count"}, and nothing has piled up. Today earns 30 bonus XP.</p>
      )}
      {comebacks.map((c) => (
        <p key={c.problemId} className="rounded-xl bg-marigold-soft p-4">
          <strong>{o.byId.get(c.problemId)?.title}</strong> had you stuck on {shortDate(c.stuckOn)}. Today you solved it alone.
        </p>
      ))}

      <TimerCard
        key={data.active?.id ?? "idle"}
        staleDate={stale ? data.active!.studyDate : null}
        startedAt={data.active?.startedAt.getTime() ?? null}
        serverNow={now.getTime()}
        savedMinutes={o.days.get(o.today)?.minutes ?? 0}
        firstProblemId={firstOpen?.id ?? null}
        kept={streak.todayKept}
      />

      {!hasPlan && (
        <section className="card">
          <h2 className="text-lg font-semibold">Your plan is empty</h2>
          <p className="mt-1 text-muted">Import your day-by-day list and today&apos;s problems appear here.</p>
          <Link href="/plan" className="btn btn-main mt-3">Import your list</Link>
        </section>
      )}

      {plan.state === "allDone" && (
        <section className="card bg-pine-soft">
          <h2 className="text-xl font-semibold">You finished the whole plan</h2>
          <p className="mt-1">{plural(o.attempted.size, "problem")}, one day at a time. Reviews still appear here, and you can add more in <Link href="/plan" className="underline underline-offset-4">Plan</Link>.</p>
        </section>
      )}
      {plan.state === "setDone" && (
        <section className="card bg-pine-soft">
          <h2 className="text-xl font-semibold">{plan.problems[0].dayLabel} is done</h2>
          <p className="mt-1">You can stop here. The next set waits for tomorrow.</p>
          <Link href="/?more=1" className="btn btn-quiet mt-3">Keep going</Link>
        </section>
      )}

      {o.review && !todays.has(o.review.id) && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">One to try again</h2>
          {card(o.review, `You last tried this on ${shortDate(data.attempts.findLast((a) => a.problemId === o.review!.id)!.studyDate)}.`)}
        </section>
      )}

      {plan.problems.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{plan.problems[0].dayLabel}</h2>
          {plan.problems.map((p) => card(p))}
        </section>
      )}
      {others.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Also done today</h2>
          {others.map((p) => card(p))}
        </section>
      )}

      {hasPlan && !active && !streak.todayKept && <SlotPicker slot={slot} hasReminders={subs.length > 0} />}

      <section className="card">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Level {o.level.level}</h2>
          <p className="text-sm text-muted tabular-nums">{todayXp > 0 ? `+${todayXp} XP today · ` : ""}{o.level.need - o.level.into} XP to level {o.level.level + 1}</p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-marigold-soft">
          <div className="h-full rounded-full bg-marigold" style={{ width: `${(o.level.into / o.level.need) * 100}%` }} />
        </div>
        <p className="mt-4 text-sm"><span className="font-medium">This week:</span> {o.challenge.name}. {o.challenge.won ? "Done!" : <span className="tabular-nums">{o.challenge.progress} of {o.challenge.target}.</span>}</p>
      </section>
    </div>
  );
}

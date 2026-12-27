import type { Days } from "@/lib/game/days";
import type { Streak } from "@/lib/game/streak";
import { addDays } from "@/lib/game/studyDay";
import { shortDate } from "@/lib/format";

export type DayState = "full" | "kept" | "frozen" | "missed" | "open" | "none";

export const STATE_NAME: Record<DayState, string> = {
  full: "full day", kept: "showed up", frozen: "freeze used", missed: "missed", open: "still open", none: "before you started",
};

export function dayState(date: string, today: string, days: Days, frozen: Set<string>, firstDay: string | null): DayState {
  const d = days.get(date);
  if (d?.full) return "full";
  if (d?.kept) return "kept";
  if (date === today) return "open";
  if (frozen.has(date)) return "frozen";
  return firstDay === null || date < firstDay ? "none" : "missed";
}

function Stop({ state }: { state: DayState }) {
  if (state === "none") return <circle r="3" className="fill-line" />;
  if (state === "missed") return <circle r="6" className="fill-surface stroke-line" strokeWidth="3" />;
  if (state === "open") return <circle r="9" className="fill-surface stroke-gold" strokeWidth="3" strokeDasharray="4 3.5" />;
  if (state === "frozen") return <><circle r="8.5" className="fill-ice" /><path d="M0-5V5M-4.3-2.5 4.3 2.5M-4.3 2.5 4.3-2.5" className="stroke-white" strokeWidth="1.8" strokeLinecap="round" /></>;
  if (state === "kept") return <><circle r="8.5" className="fill-surface stroke-gold" strokeWidth="3" /><circle r="3.5" className="fill-gold" /></>;
  return <><circle r="10" className="fill-gold" /><path d="m-4 .3 2.8 2.8L4.2-2.8" className="fill-none stroke-surface" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></>;
}

const COUNT = 14;
const WEEKDAY = "SMTWTFS";

/** The last two weeks, one stop per day in two rows. */
export function Fortnight({ days, streak, today }: { days: Days; streak: Streak; today: string }) {
  const frozen = new Set(streak.frozenDates);
  const firstDay = [...days].filter(([, d]) => d.kept).map(([date]) => date).sort()[0] ?? null;
  const stops = Array.from({ length: COUNT }, (_, i) => {
    const date = addDays(today, i - COUNT + 1);
    return { date, state: dayState(date, today, days, frozen, firstDay), x: 18 + (i % 7) * 40, y: i < 7 ? 16 : 56 };
  });
  return (
    <svg viewBox="0 0 276 92" className="block w-full max-w-sm" role="img" aria-label={`Last 14 days. ${stops.map((s) => `${shortDate(s.date)}: ${STATE_NAME[s.state]}`).join(", ")}`}>
      <path d="M18 16H258M18 56H258" className="stroke-line" strokeWidth="4" strokeLinecap="round" />
      {stops.map((s) => (
        <g key={s.date} transform={`translate(${s.x} ${s.y})`}>
          <title>{`${shortDate(s.date)}: ${STATE_NAME[s.state]}`}</title>
          <g className={s.date === today && s.state !== "open" ? "arrive" : undefined}><Stop state={s.state} /></g>
        </g>
      ))}
      {stops.slice(7).map((s) => <text key={s.date} x={s.x} y={87} textAnchor="middle" className={`text-[12px] ${s.date === today ? "fill-ink font-bold" : "fill-muted"}`}>{WEEKDAY[new Date(`${s.date}T00:00:00Z`).getUTCDay()]}</text>)}
    </svg>
  );
}

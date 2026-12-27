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

const ring = (n: number, r: number, size: number, turn = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + turn) / n) * Math.PI * 2;
    return <circle key={i} cx={(Math.cos(a) * r).toFixed(2)} cy={(Math.sin(a) * r).toFixed(2)} r={size} />;
  });

/** One day on the garland, drawn around 0,0 with a radius of about 14. */
export function Flower({ state }: { state: DayState }) {
  if (state === "none") return <circle r="2.5" className="fill-line" />;
  if (state === "missed") return <circle r="6" className="fill-bg stroke-line" strokeWidth="2" />;
  if (state === "open") return <circle r="10" className="fill-surface stroke-marigold" strokeWidth="2" strokeDasharray="3.5 3.5" />;
  if (state === "frozen") {
    return (
      <g>
        <g className="fill-ice-soft stroke-ice" strokeWidth="1.5">{ring(6, 6.5, 4)}</g>
        <circle r="4" className="fill-ice" />
      </g>
    );
  }
  return (
    <g>
      <g className={state === "full" ? "fill-marigold-deep" : "fill-marigold"}>{ring(10, state === "full" ? 9.5 : 7.5, 4.2)}</g>
      <g className="fill-marigold">{ring(8, 5, 3.6, 0.5)}</g>
      <circle r="3.4" className="fill-marigold-deep" />
    </g>
  );
}

const COUNT = 14;
const WIDTH = 560;

export function Garland({ days, streak, today }: { days: Days; streak: Streak; today: string }) {
  const frozen = new Set(streak.frozenDates);
  const firstDay = [...days].filter(([, d]) => d.kept).map(([date]) => date).sort()[0] ?? null;
  const dates = Array.from({ length: COUNT }, (_, i) => addDays(today, i - COUNT + 1));
  const states = dates.map((d) => dayState(d, today, days, frozen, firstDay));
  const x = (i: number) => 20 + (i * (WIDTH - 40)) / (COUNT - 1);
  // The string hangs in a shallow curve, lowest in the middle.
  const y = (i: number) => 20 + 26 * (1 - (2 * i / (COUNT - 1) - 1) ** 2);
  const summary = dates.map((d, i) => `${shortDate(d)}: ${STATE_NAME[states[i]]}`).join(", ");

  return (
    <svg viewBox={`0 0 ${WIDTH} 84`} className="block w-full" role="img" aria-label={`Last 14 days. ${summary}`}>
      <path d={`M0 12 L${dates.map((_, i) => `${x(i).toFixed(1)} ${y(i).toFixed(1)}`).join(" L")} L${WIDTH} 12`} className="fill-none stroke-pine" strokeWidth="2" strokeLinejoin="round" opacity="0.55" />
      {dates.map((d, i) => (
        <g key={d} transform={`translate(${x(i).toFixed(1)} ${y(i).toFixed(1)})`}>
          <title>{`${shortDate(d)}: ${STATE_NAME[states[i]]}`}</title>
          <g className={d === today && states[i] !== "open" ? "bloom" : undefined}><Flower state={states[i]} /></g>
        </g>
      ))}
    </svg>
  );
}

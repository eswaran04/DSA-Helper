"use client";

import { useEffect, useRef, useState } from "react";

export interface HeatDay {
  date: string;
  label: string;
  state: "full" | "kept" | "frozen" | "missed" | "open" | "none" | "future";
  detail: string;
}

const CELL = 11;
const STEP = 13;
const FILL: Record<HeatDay["state"], string> = {
  full: "fill-pine", kept: "fill-pine opacity-50", frozen: "fill-ice", missed: "fill-line", open: "fill-surface stroke-marigold",
  none: "fill-line opacity-50", future: "fill-line opacity-50",
};

/** One square per day of the year, in weekly columns starting on Monday. */
export function YearMap({ days, months, firstWeekday }: { days: HeatDay[]; months: { name: string; index: number }[]; firstWeekday: number }) {
  const [at, setAt] = useState<number | null>(null);
  const column = (i: number) => Math.floor((i + firstWeekday) / 7);
  const width = (column(days.length - 1) + 1) * STEP;
  const shown = at === null ? null : days[at];

  // On a phone the year is wider than the screen, so open it at today.
  const scroller = useRef<HTMLDivElement>(null);
  const firstFuture = days.findIndex((d) => d.state === "future");
  const todayX = (firstFuture < 0 ? days.length : firstFuture) / 7 * STEP;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = todayX - el.clientWidth + 3 * STEP;
  }, [todayX]);

  return (
    <div>
      <div ref={scroller} className="overflow-x-auto pb-1">
        <svg width={width} height={7 * STEP + 18} role="img" aria-label="Study days this year. The table below lists them." onPointerLeave={() => setAt(null)}>
          {months.map((m) => <text key={m.name} x={column(m.index) * STEP} y={11} className="fill-muted text-[11px]">{m.name}</text>)}
          {days.map((d, i) => {
            const x = column(i) * STEP;
            const y = 18 + ((i + firstWeekday) % 7) * STEP;
            return (
              <g key={d.date} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
                <rect x={x - 1} y={y - 1} width={STEP} height={STEP} fill="transparent" />
                <rect x={x} y={y} width={CELL} height={CELL} rx={3} className={`${FILL[d.state]} ${at === i ? "stroke-ink" : ""}`} strokeWidth={1.5} />
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-2 min-h-5 text-sm text-muted">{shown ? `${shown.label}: ${shown.detail}` : "Point at or tap a day to see it."}</p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {([["full", "Full day"], ["kept", "Showed up"], ["frozen", "Freeze used"], ["missed", "Missed"]] as const).map(([s, name]) => (
          <li key={s} className="flex items-center gap-1.5"><svg width="11" height="11" aria-hidden="true"><rect width="11" height="11" rx="3" className={FILL[s]} /></svg>{name}</li>
        ))}
      </ul>
    </div>
  );
}

export interface WeekPoint {
  label: string;
  value: number;
  count: number;
}

/** Average confidence by week, on a fixed scale from 1 to 5. */
export function ConfidenceLine({ points }: { points: WeekPoint[] }) {
  const [at, setAt] = useState<number | null>(null);
  // Drawn at its real width, so the text stays readable on a phone.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const H = 170, L = 24, R = 40, T = 12, B = 26;
  const x = (i: number) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const y = (v: number) => T + ((5 - v) / 4) * (H - T - B);
  const last = points.length - 1;
  const p = at === null ? null : points[at];
  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Average confidence by week. The table below lists the values."
        onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => {
          const area = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - area.left) / area.width) * W;
          setAt(points.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0));
        }}>
        {[1, 3, 5].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-line" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-muted text-[13px]">{v}</text>
          </g>
        ))}
        <text x={x(0)} y={H - 6} textAnchor={points.length === 1 ? "middle" : "start"} className="fill-muted text-[13px]">{points[0].label}</text>
        {last > 0 && <text x={x(last)} y={H - 6} textAnchor="end" className="fill-muted text-[13px]">{points[last].label}</text>}
        {at !== null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} className="stroke-muted" />}
        <polyline points={points.map((q, i) => `${x(i)},${y(q.value)}`).join(" ")} className="fill-none stroke-pine" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {[...new Set([last, ...(at === null ? [] : [at])])].map((i) => <circle key={i} cx={x(i)} cy={y(points[i].value)} r="5" className="fill-pine stroke-surface" strokeWidth="2" />)}
        <text x={x(last) + 10} y={y(points[last].value) + 5} className="fill-ink text-[14px] font-semibold">{points[last].value.toFixed(1)}</text>
      </svg>
      <p className="mt-1 min-h-5 text-sm text-muted">{p ? `Week of ${p.label}: ${p.value.toFixed(1)} from ${p.count} ${p.count === 1 ? "result" : "results"}` : "Point at or tap the line to see a week."}</p>
    </div>
  );
}

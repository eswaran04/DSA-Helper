export interface StripDay {
  day: number;
  done: boolean;
  here: boolean;
}

/** The days of the current sprint, drawn on the coloured panel. */
export function SprintStrip({ label, days }: { label: string; days: StripDay[] }) {
  const at = days.findIndex((d) => d.here);
  const share = days.length > 1 ? (Math.max(0, at) / (days.length - 1)) * 100 : 0;
  return (
    <div role="img" aria-label={`${label}: ${days.filter((d) => d.done).length} of ${days.length} days done`}>
      <div className="relative flex justify-between">
        <span className="absolute inset-x-4 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/25"><span className="block h-full rounded-full bg-white transition-[width] duration-700" style={{ width: `${share}%` }} /></span>
        {days.map((d) => (
          <span key={d.day} className={`relative flex size-8 items-center justify-center rounded-full font-bold tabular-nums ${d.day > 99 ? "text-xs tracking-tight" : "text-sm"} ${d.here ? "bg-[#131416] text-white ring-[3px] ring-white" : d.done ? "bg-white text-[#131416]" : "bg-fill text-white ring-2 ring-white/60 ring-inset"}`}>{d.day}</span>
        ))}
      </div>
    </div>
  );
}

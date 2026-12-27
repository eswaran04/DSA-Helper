import type { Station } from "@/lib/stations";

const STEP = 40;
const ROW = 58;
const PAD = 22;

function Lines({ stations, columns, onPick, className }: { stations: Station[]; columns: number; onPick?: (day: number) => void; className: string }) {
  const cols = Math.min(columns, stations.length);
  const rows = Math.ceil(stations.length / cols);
  // The line turns back at each edge, like a river. The turns need a little room at both sides.
  const spot = (i: number) => {
    const row = Math.floor(i / cols);
    const k = i % cols;
    return { x: PAD + (row % 2 ? cols - 1 - k : k) * STEP, y: 34 + row * ROW, row };
  };
  const piece = (i: number) => {
    const a = spot(i - 1), b = spot(i);
    if (a.row === b.row) return `M${a.x} ${a.y}H${b.x}`;
    const out = a.row % 2 ? -1 : 1;
    return `M${a.x} ${a.y}c${out * 26} 0 ${out * 26} ${ROW} 0 ${ROW}`;
  };
  return (
    <svg viewBox={`0 0 ${2 * PAD + (cols - 1) * STEP} ${rows * ROW + 4}`} style={{ maxWidth: 2 * PAD + (cols - 1) * STEP * 1.25 }} className={className} aria-hidden="true">
      {stations.map((s, i) => i > 0 && (
        <path key={s.day} data-subject={s.subjects[0]} d={piece(i)} className="fill-none stroke-mark" strokeWidth="7" strokeLinecap="round" opacity={s.done || s.here ? 1 : 0.3} />
      ))}
      {stations.map((s, i) => {
        const { x, y } = spot(i);
        const starts = s.sprint !== null && s.sprint !== stations[i - 1]?.sprint;
        return (
          <g key={s.day} data-subject={s.subjects[0]} transform={`translate(${x} ${y})`} onClick={onPick && (() => onPick(s.day))} className={onPick && "cursor-pointer"}>
            <title>{`Day ${s.day}`}</title>
            <rect x={-STEP / 2} y={-ROW / 2} width={STEP} height={ROW} fill="transparent" />
            {starts && <text y="-16" textAnchor="middle" className="fill-muted text-[12px] font-semibold">{s.sprint}</text>}
            {s.here ? (
              <>
                <circle r="10" className="here fill-mark" />
                <circle r="11" className="fill-ink stroke-surface" strokeWidth="3" />
                <circle r="4" className="fill-surface" />
              </>
            ) : (
              <circle r={s.subjects.length > 1 ? 8 : 6} className={`${s.done ? "fill-mark" : "fill-surface"} ${s.subjects.length > 1 ? "stroke-ink" : "stroke-mark"}`} strokeWidth="3" />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** The whole plan as one line that changes colour with the subject. The list below says the same in words. */
export function RouteMap({ stations, onPick }: { stations: Station[]; onPick?: (day: number) => void }) {
  return (
    <>
      <Lines stations={stations} columns={9} onPick={onPick} className="mx-auto block w-full sm:hidden" />
      <Lines stations={stations} columns={23} onPick={onPick} className="hidden w-full sm:block" />
    </>
  );
}

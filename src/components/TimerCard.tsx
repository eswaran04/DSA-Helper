"use client";

import { useState } from "react";
import { startStudy, stopStudy } from "@/app/actions";
import { duration, shortDate } from "@/lib/format";
import { useRun, useServerNow } from "./hooks";

interface Props {
  startedAt: number | null;
  serverNow: number;
  /** Minutes already saved today. */
  savedMinutes: number;
  firstProblemId: number | null;
  kept: boolean;
  /** Set when the timer was left running on an earlier day. */
  staleDate: string | null;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ""}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};

export function TimerCard({ startedAt, serverNow, savedMinutes, firstProblemId, kept, staleDate }: Props) {
  const now = useServerNow(serverNow);
  const { pending, error, run } = useRun();
  const [ask, setAsk] = useState<number | null>(null);
  const [real, setReal] = useState("60");

  const running = startedAt !== null;
  const elapsed = running ? now - startedAt : 0;
  const total = savedMinutes + Math.floor(elapsed / 60_000);

  const stop = (minutes: number | null) =>
    run(async () => {
      const r = await stopStudy(minutes);
      setAsk(r.status === "ask" ? r.elapsed : null);
    });

  const askForm = (question: string, max: number) => (
    <form className="mt-4 rounded-xl bg-marigold-soft p-4" onSubmit={(e) => { e.preventDefault(); stop(Number(real)); }}>
      <label htmlFor="real" className="label">{question} How many minutes did you really study?</label>
      <div className="flex gap-2">
        <input id="real" className="field max-w-28" type="number" inputMode="numeric" min={0} max={Math.min(max, 1440)} required value={real} onChange={(e) => setReal(e.target.value)} />
        <button className="btn btn-main" disabled={pending}>Save</button>
      </div>
    </form>
  );
  const problem = error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>;

  if (staleDate) {
    return (
      <section className="card" aria-label="Study timer">
        <h2 className="text-lg font-semibold">First, settle the last session</h2>
        {askForm(`You left the timer running on ${shortDate(staleDate)}.`, Math.floor(elapsed / 60_000))}
        {problem}
      </section>
    );
  }

  return (
    <section className="card" aria-label="Study timer">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          {running ? (
            <p className="font-display text-5xl font-semibold tabular-nums" role="timer">{clock(elapsed)}</p>
          ) : (
            <p className="font-display text-2xl font-semibold">{total > 0 ? `${duration(total)} today` : kept ? "Today counts" : "10 minutes is enough to start"}</p>
          )}
          <p className="mt-1 text-sm text-muted">
            {total >= 60 ? (running ? "Your hour is done. Stop the timer to save it." : "Your hour is done.")
              : kept ? `${60 - total} min to a full hour. Today already counts.`
              : total < 10 ? `${10 - total} more min keeps your streak.`
              : "That is enough for today. Stop the timer to save it, or carry on to the full hour."}
          </p>
        </div>
        {running ? (
          <button className="btn btn-quiet" disabled={pending} onClick={() => stop(null)}>Stop timer</button>
        ) : (
          <button className="btn btn-main min-w-40 text-lg" disabled={pending} onClick={() => run(() => startStudy(firstProblemId))}>
            {total > 0 ? "Continue" : "Start"}
          </button>
        )}
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-pine-soft" role="progressbar" aria-label="Minutes towards one hour" aria-valuemin={0} aria-valuemax={60} aria-valuenow={Math.min(60, total)}>
        <div className="h-full rounded-full bg-pine" style={{ width: `${Math.min(100, (total / 60) * 100)}%` }} />
      </div>
      {ask !== null && running && askForm(`The timer ran for ${duration(ask)}.`, ask)}
      {problem}
    </section>
  );
}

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
    <form className="mt-4 w-full rounded-2xl bg-surface p-4 text-ink" onSubmit={(e) => { e.preventDefault(); stop(Number(real)); }}>
      <label htmlFor="real" className="label">{question} How many minutes did you really study?</label>
      <div className="flex gap-2">
        <input id="real" className="field max-w-28" type="number" inputMode="numeric" min={0} max={Math.min(max, 1440)} required value={real} onChange={(e) => setReal(e.target.value)} />
        <button className="btn btn-main" disabled={pending}>Save</button>
      </div>
    </form>
  );
  const problem = error && <p role="alert" className="mt-3 text-sm font-medium">{error}</p>;

  if (staleDate) {
    return (
      <section aria-label="Study timer" className="lg:w-72">
        <h2 className="h2 mb-3">First, settle the last session</h2>
        {askForm(`You left the timer running on ${shortDate(staleDate)}.`, Math.floor(elapsed / 60_000))}
        {problem}
      </section>
    );
  }

  const share = Math.min(1, total / 60);
  const around = 2 * Math.PI * 88;
  return (
    <section aria-label="Study timer" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 lg:block lg:w-56 lg:text-center">
      <div className="relative size-32 lg:mx-auto lg:size-52" role="progressbar" aria-label="Minutes towards one hour" aria-valuemin={0} aria-valuemax={60} aria-valuenow={Math.min(60, total)}>
        <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="100" cy="100" r="88" className="fill-none stroke-black/20" strokeWidth="12" />
          {share > 0 && <circle cx="100" cy="100" r="88" className="fill-none stroke-white transition-[stroke-dashoffset] duration-700" strokeWidth="12" strokeLinecap="round" strokeDasharray={around} strokeDashoffset={around * (1 - share)} />}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {running ? <p className="text-2xl font-extrabold tracking-tight tabular-nums lg:text-4xl" role="timer">{clock(elapsed)}</p> : <p className="text-4xl leading-none lg:text-6xl font-extrabold tracking-tight tabular-nums">{total}</p>}
          <p className="mt-1 text-sm font-medium">{running ? "studying" : "of 60 min"}</p>
        </div>
      </div>
      <div>
      {running ? (
        <button className="btn btn-white w-full lg:mt-4 lg:w-44" disabled={pending} onClick={() => stop(null)}>Stop timer</button>
      ) : (
        <button className="btn btn-white w-full text-lg lg:mt-4 lg:w-44" disabled={pending} onClick={() => run(() => startStudy(firstProblemId))}>{total > 0 ? "Continue" : "Start"}</button>
      )}
      <p className="mt-3 text-sm font-medium">
        {total >= 60 ? (running ? "Your hour is done. Stop the timer to save it." : "Your hour is done.")
          : kept ? `Today counts. ${60 - total} min to a full hour.`
          : total < 10 ? (total === 0 ? "10 minutes is enough to keep your streak." : `${10 - total} more min keeps your streak.`)
          : "That is enough for today. Stop to save it, or carry on to the full hour."}
      </p>
      </div>
      <div className="col-span-full">
        {ask !== null && running && askForm(`The timer ran for ${duration(ask)}.`, ask)}
        {problem}
      </div>
    </section>
  );
}

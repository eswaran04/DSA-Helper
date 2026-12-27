"use client";

import { useId, useState } from "react";
import { logResult, startStudy, undoResult } from "@/app/actions";
import type { Outcome } from "@/lib/game/types";
import { useRun, useServerNow } from "./hooks";

export interface CardProblem {
  id: number;
  title: string;
  link: string | null;
  topic: string | null;
  difficulty: string | null;
  hint: string | null;
}

interface Props {
  problem: CardProblem;
  serverNow: number;
  /** When you began this problem, if you are on it now. */
  focusedSince: number | null;
  done: { outcome: Outcome; confidence: number } | null;
  /** Shown above a problem that has come back for another try. */
  note?: string;
}

const OUTCOMES: { id: Outcome; label: string; done: string }[] = [
  { id: "alone", label: "Solved it alone", done: "Solved alone" },
  { id: "hint", label: "Solved with a hint", done: "Solved with a hint" },
  { id: "stuck", label: "Got stuck, read the solution", done: "Stuck, coming back in 3 days" },
];

const STEPS = [
  { at: 0, text: "Read it twice. Say what goes in and what comes out." },
  { at: 10, text: "Restate it in your own words. Work through a tiny example by hand." },
  { at: 20, text: "Write the brute force. Slow and correct is a real start." },
  { at: 30, text: "Name the pattern it looks like: two pointers, window, hashing, recursion, graph?" },
  { at: 40, text: "Read the solution now, without guilt. Log it as stuck and it will come back." },
];

function Ladder({ since, serverNow, hint }: { since: number; serverNow: number; hint: string | null }) {
  const now = useServerNow(serverNow);
  const minutes = Math.floor((now - since) / 60_000);
  const step = STEPS.findLastIndex((s) => minutes >= s.at);
  const next = STEPS[step + 1];
  return (
    <div className="mt-3 rounded-xl bg-pine-soft p-3">
      <p aria-live="polite">{STEPS[Math.max(0, step)].text}</p>
      {minutes >= 30 && hint && <p className="mt-2"><span className="font-medium">Hint:</span> {hint}</p>}
      <p className="mt-1 text-sm text-muted">{minutes} min on this problem.{next ? ` Next nudge at ${next.at} min.` : ""}</p>
    </div>
  );
}

function ResultForm({ problemId, onCancel }: { problemId: number; onCancel: () => void }) {
  const { pending, error, run } = useRun();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const form = useId();

  return (
    <form
      className="mt-4 space-y-4 border-t border-line pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (outcome && confidence) run(() => logResult({ problemId, outcome, confidence, note }));
      }}
    >
      <fieldset>
        <legend className="label">How did it go?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {OUTCOMES.map((o) => (
            <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm has-checked:border-pine has-checked:bg-pine-soft">
              <input type="radio" name={`${form}-outcome`} required className="accent-pine" checked={outcome === o.id} onChange={() => setOutcome(o.id)} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">How confident do you feel about it now?</legend>
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex size-11 cursor-pointer items-center justify-center rounded-xl border border-line tabular-nums has-checked:border-pine has-checked:bg-pine has-checked:text-on-pine has-focus-visible:outline-2 has-focus-visible:outline-pine">
              <input type="radio" name={`${form}-confidence`} required className="sr-only" checked={confidence === n} onChange={() => setConfidence(n)} />
              {n}
            </label>
          ))}
        </div>
        <p className="mt-1 text-sm text-muted">1 is lost, 5 is could teach it.</p>
      </fieldset>
      <div>
        <label htmlFor={`${form}-note`} className="label">What clicked, or what tripped you up? (optional)</label>
        <textarea id={`${form}-note`} className="field" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-main" disabled={pending}>Save result</button>
        <button type="button" className="btn-text" disabled={pending} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function ProblemCard({ problem, serverNow, focusedSince, done, note }: Props) {
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState(false);
  const details = [problem.topic, problem.difficulty].filter(Boolean).join(" · ");

  return (
    <article className={`card ${focusedSince !== null ? "border-pine" : ""}`}>
      {note && <p className="mb-2 text-sm font-medium text-ice">{note}</p>}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold break-words">
            {problem.link ? (
              <a href={problem.link} target="_blank" rel="noreferrer" className="underline decoration-line decoration-2 underline-offset-4 hover:decoration-pine">{problem.title}</a>
            ) : problem.title}
          </h3>
          {details && <p className="mt-0.5 text-sm text-muted">{details}</p>}
        </div>
        {done && <span className="shrink-0 rounded-lg bg-pine-soft px-2 py-1 text-sm font-medium">Done</span>}
      </div>

      {done ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
          <p className="text-sm text-muted">{OUTCOMES.find((o) => o.id === done.outcome)!.done}. Confidence {done.confidence} of 5.</p>
          <button className="btn-text" disabled={pending} onClick={() => run(async () => { await undoResult(problem.id); setOpen(false); })}>Undo</button>
        </div>
      ) : (
        <>
          {focusedSince !== null && <Ladder since={focusedSince} serverNow={serverNow} hint={problem.hint} />}
          {open ? (
            <ResultForm problemId={problem.id} onCancel={() => setOpen(false)} />
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {focusedSince === null && <button className="btn btn-quiet" disabled={pending} onClick={() => run(() => startStudy(problem.id))}>Work on this</button>}
              <button className={`btn ${focusedSince !== null ? "btn-main" : "btn-quiet"}`} onClick={() => setOpen(true)}>Log result</button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </article>
  );
}

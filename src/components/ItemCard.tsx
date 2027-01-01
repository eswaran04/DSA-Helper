"use client";

import { useId, useState } from "react";
import { logResult, startStudy, undoResult } from "@/app/actions";
import type { Outcome } from "@/lib/game/types";
import type { Subject } from "@/lib/subjects";
import { BoardLink } from "./BoardLink";
import { useRun, useServerNow } from "./hooks";
import { SubjectIcon } from "./Subject";

export interface Item {
  id: number;
  title: string;
  link: string | null;
  topics: string[];
  difficulty: string | null;
  hint: string | null;
  subject: Subject;
  lesson: boolean;
  /** Something is on its board. */
  board: boolean;
}

interface Props {
  item: Item;
  serverNow: number;
  /** When you began this item, if you are on it now. */
  focusedSince: number | null;
  done: { outcome: Outcome; confidence: number } | null;
  /** Shown above something that has come back for another try. */
  note?: string;
  /** The timer is on, but perhaps for something else. */
  running?: boolean;
  /** The large version on the coloured panel. */
  hero?: boolean;
}

const OUTCOMES: { id: Outcome; problem: [label: string, done: string]; lesson: [label: string, done: string] }[] = [
  { id: "alone", problem: ["Solved it alone", "Solved alone"], lesson: ["Understood it", "Understood"] },
  { id: "hint", problem: ["Solved with a hint", "Solved with a hint"], lesson: ["Understood most of it", "Mostly understood"] },
  { id: "stuck", problem: ["Got stuck, read the solution", "Stuck, coming back in 3 days"], lesson: ["Lost me, show it again", "Coming back in 3 days"] },
];

const PROBLEM_STEPS = [
  { at: 0, text: "Read it twice. Say what goes in and what comes out." },
  { at: 10, text: "Restate it in your own words. Work through a tiny example by hand." },
  { at: 20, text: "Write the brute force. Slow and correct is a real start." },
  { at: 30, text: "Name the pattern it looks like: two pointers, window, hashing, recursion, graph?" },
  { at: 40, text: "Read the solution now, without guilt. Log it as stuck and it will come back." },
];
const LESSON_STEPS = [
  { at: 0, text: "Skim the headings first. What question does this lesson answer?" },
  { at: 10, text: "Pause and say the main idea out loud, in one sentence." },
  { at: 20, text: "Close it. Write three lines from memory, then check them." },
  { at: 35, text: "Log it now, even if parts are unclear. It can come back." },
];

function Ladder({ since, serverNow, item }: { since: number; serverNow: number; item: Item }) {
  const now = useServerNow(serverNow);
  const minutes = Math.floor((now - since) / 60_000);
  const steps = item.lesson ? LESSON_STEPS : PROBLEM_STEPS;
  const step = steps.findLastIndex((s) => minutes >= s.at);
  const next = steps[step + 1];
  return (
    <div className="mt-5 well max-w-xl rounded-2xl p-4">
      <p aria-live="polite" className="text-lg leading-snug font-medium">{steps[Math.max(0, step)].text}</p>
      {minutes >= 30 && item.hint && <p className="mt-2"><span className="font-bold">Hint:</span> {item.hint}</p>}
      <p className="mt-2 text-sm">{minutes} min on this.{next ? ` Next nudge at ${next.at} min.` : ""}</p>
    </div>
  );
}

function ResultForm({ item, onCancel }: { item: Item; onCancel: () => void }) {
  const { pending, error, run } = useRun();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const form = useId();

  return (
    <form
      className="mt-4 space-y-5 rounded-2xl bg-surface p-4 text-ink ring-1 ring-line sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (outcome && confidence) run(() => logResult({ problemId: item.id, outcome, confidence, note }));
      }}
    >
      <fieldset>
        <legend className="label">How did it go?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {OUTCOMES.map((o) => (
            <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-line px-3 py-2 text-sm font-medium has-checked:border-mark has-checked:bg-mark-soft">
              <input type="radio" name={`${form}-outcome`} required className="accent-mark" checked={outcome === o.id} onChange={() => setOutcome(o.id)} />
              {(item.lesson ? o.lesson : o.problem)[0]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">How confident do you feel about it now?</legend>
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex size-11 cursor-pointer items-center justify-center rounded-xl border-2 border-line font-bold tabular-nums has-checked:border-mark has-checked:bg-mark-soft has-focus-visible:outline-3 has-focus-visible:outline-mark">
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

export function ItemCard({ item, serverNow, focusedSince, done, note, running = false, hero = false }: Props) {
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState(false);
  const outcome = done && OUTCOMES.find((o) => o.id === done.outcome)!;
  const facts = [item.lesson ? "Lesson" : "Problem", item.difficulty, ...item.topics.slice(0, 2)].filter(Boolean);
  const form = open && !done && <ResultForm item={item} onCancel={() => setOpen(false)} />;
  const problem = error && <p role="alert" className={`mt-2 text-sm font-medium ${hero ? "" : "text-danger"}`}>{error}</p>;

  if (hero) {
    return (
      <article>
        {note && <p className="mb-2 font-semibold">{note}</p>}
        <h2 className="text-3xl leading-[1.08] font-extrabold tracking-tight break-words sm:text-5xl">{item.title}</h2>
        <p className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">{facts.map((f) => <span key={f} className="well rounded-full px-3 py-1">{f}</span>)}</p>
        {focusedSince !== null && <Ladder since={focusedSince} serverNow={serverNow} item={item} />}
        {form || (
          <div className="mt-5 flex flex-wrap gap-2">
            {running && focusedSince === null && <button className="btn btn-white" disabled={pending} onClick={() => run(() => startStudy(item.id))}>Work on this</button>}
            {item.link && <a href={item.link} target="_blank" rel="noreferrer" className={`btn ${focusedSince === null ? "btn-glass" : "btn-white"}`}>Open {item.lesson ? "lesson" : "problem"}<span aria-hidden="true">↗</span></a>}
            <BoardLink item={item.id} title={item.title} filled={item.board} className="btn btn-glass" />
            <button className="btn btn-glass" onClick={() => setOpen(true)}>Log result</button>
          </div>
        )}
        {problem}
      </article>
    );
  }

  return (
    <article data-subject={item.subject.key} className="group relative pb-5 pl-12 last:pb-0">
      <span aria-hidden="true" className="absolute top-3 bottom-[-12px] left-[14px] w-1.5 rounded-full bg-mark opacity-30 group-last:hidden" />
      <span aria-hidden="true" className={`absolute top-0 left-0 flex size-[34px] items-center justify-center rounded-full border-[3px] border-mark ${done ? "arrive bg-mark text-surface" : "bg-surface text-mark"}`}>
        {done ? <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg> : <SubjectIcon of={item.subject.key} className="size-[18px]" />}
      </span>
      {note && <p className="text-sm font-semibold text-mark">{note}</p>}
      <div className="flex flex-wrap items-start justify-between gap-x-4 sm:flex-nowrap">
        <div className="min-w-0 pt-1">
          <h3 className="text-lg leading-snug font-bold break-words">
            {item.link ? <a href={item.link} target="_blank" rel="noreferrer" className="link">{item.title}</a> : item.title}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            {done && outcome ? <><span className="font-semibold text-ink">Done</span><span>. {(item.lesson ? outcome.lesson : outcome.problem)[1]}. Confidence {done.confidence} of 5.</span></> : facts.join(" · ")}
          </p>
        </div>
        {(done || !open) && (
          <div className="flex max-w-full shrink-0 flex-wrap gap-x-4">
            <BoardLink item={item.id} title={item.title} filled={item.board} className="btn-text gap-1.5" />
            {done ? (
              <button className="btn-text" disabled={pending} onClick={() => run(async () => { await undoResult(item.id); setOpen(false); })}>Undo</button>
            ) : (
              <>
                <button className="btn-text" disabled={pending} onClick={() => run(() => startStudy(item.id))}>Work on this</button>
                <button className="btn-text" onClick={() => setOpen(true)}>Log result</button>
              </>
            )}
          </div>
        )}
      </div>
      {form}
      {problem}
    </article>
  );
}

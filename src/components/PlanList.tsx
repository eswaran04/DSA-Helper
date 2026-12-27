"use client";

import { useId, useState } from "react";
import { deleteProblem, saveProblem, swapDays } from "@/app/actions";
import { useRun } from "./hooks";

export interface PlanItem {
  id: number;
  day: number;
  title: string;
  link: string | null;
  topic: string | null;
  difficulty: string | null;
  hint: string | null;
  done: boolean;
}

export interface PlanDay {
  day: number;
  label: string;
  items: PlanItem[];
}

function EditForm({ item, day, onClose }: { item: PlanItem | null; day: number; onClose: () => void }) {
  const { pending, error, setError, run } = useRun();
  const form = useId();
  const fields = [
    { name: "title", label: "Problem", value: item?.title, required: true, wide: true },
    { name: "link", label: "Link", value: item?.link, type: "url", wide: true },
    { name: "day", label: "Place in plan (day)", value: item?.day ?? day, type: "number", required: true },
    { name: "topic", label: "Topic", value: item?.topic },
    { name: "difficulty", label: "Difficulty", value: item?.difficulty },
    { name: "hint", label: "Hint", value: item?.hint },
  ];
  return (
    <form className="grid gap-3 rounded-xl bg-bg p-3 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const text = (name: string) => String(data.get(name) ?? "");
      run(async () => {
        const problem = await saveProblem(item?.id ?? null, {
          title: text("title"), day: Number(text("day")), link: text("link"),
          topic: text("topic"), difficulty: text("difficulty"), hint: text("hint"),
        });
        if (problem) setError(problem);
        else onClose();
      });
    }}>
      {fields.map((f) => (
        <div key={f.name} className={f.wide ? "sm:col-span-2" : undefined}>
          <label htmlFor={`${form}-${f.name}`} className="label">{f.label}</label>
          <input id={`${form}-${f.name}`} name={f.name} type={f.type ?? "text"} min={f.type === "number" ? 1 : undefined} required={f.required} defaultValue={f.value ?? ""} className="field" />
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-danger sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn btn-main" disabled={pending}>Save</button>
        <button type="button" className="btn-text" disabled={pending} onClick={onClose}>Cancel</button>
        {item && !item.done && (
          <button type="button" className="btn-text ml-auto text-danger" disabled={pending} onClick={() => {
            if (!confirm(`Delete "${item.title}" from your plan?`)) return;
            run(async () => {
              const problem = await deleteProblem(item.id);
              if (problem) setError(problem);
            });
          }}>Delete</button>
        )}
      </div>
    </form>
  );
}

export function PlanList({ days, currentDay }: { days: PlanDay[]; currentDay: number | null }) {
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  // Finished days are history, so only days with open problems can trade places.
  const movable = days.filter((d) => d.day > 0 && d.items.some((i) => !i.done));

  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {days.map((d) => {
        const done = d.items.filter((i) => i.done).length;
        const at = movable.indexOf(d);
        const before = at < 0 ? undefined : movable[at - 1];
        const after = at < 0 ? undefined : movable[at + 1];
        return (
          <details key={d.day} open={d.day === currentDay} className="rounded-2xl border border-line bg-surface">
            <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2">
              <span className="font-medium">{d.label}{d.day === currentDay && <span className="ml-2 rounded-lg bg-pine-soft px-2 py-0.5 text-sm">You are here</span>}</span>
              <span className="text-sm text-muted tabular-nums">{done} of {d.items.length} done</span>
            </summary>
            <div className="border-t border-line px-4 py-2">
              <ul>
                {d.items.map((i) => (
                  <li key={i.id} className="py-1">
                    {editing === i.id ? <EditForm item={i} day={d.day} onClose={() => setEditing(null)} /> : (
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {i.link ? <a href={i.link} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4 hover:decoration-pine">{i.title}</a> : i.title}
                          <span className="text-sm text-muted">{[i.topic, i.difficulty].filter(Boolean).map((t) => ` · ${t}`).join("")}{i.done ? " · done" : ""}</span>
                        </span>
                        <button className="btn-text shrink-0" aria-label={`Edit ${i.title}`} onClick={() => setEditing(i.id)}>Edit</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {d.day > 0 && (adding === d.day ? <EditForm item={null} day={d.day} onClose={() => setAdding(null)} /> : (
                <div className="flex flex-wrap gap-x-4 border-t border-line pt-1">
                  <button className="btn-text" onClick={() => setAdding(d.day)}>Add a problem</button>
                  {before && <button className="btn-text" disabled={pending} onClick={() => run(() => swapDays(d.day, before.day))}>Swap with {before.label}</button>}
                  {after && <button className="btn-text" disabled={pending} onClick={() => run(() => swapDays(d.day, after.day))}>Swap with {after.label}</button>}
                </div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

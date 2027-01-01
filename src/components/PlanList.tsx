"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import { deleteProblem, saveProblem, swapDays } from "@/app/actions";
import { stationsOf, subjectsIn } from "@/lib/stations";
import type { Subject } from "@/lib/subjects";
import { BoardLink } from "./BoardLink";
import { useRun } from "./hooks";
import { RouteMap } from "./RouteMap";
import { SubjectIcon, SubjectSign } from "./Subject";

export interface PlanItem {
  id: number;
  day: number;
  title: string;
  link: string | null;
  topic: string | null;
  difficulty: string | null;
  hint: string | null;
  done: boolean;
  doneBefore: boolean;
  subject: Subject["key"];
  /** Tells apart subjects that share the "other" colour. */
  subjectName: string;
  lesson: boolean;
  /** Something is on its board. */
  board: boolean;
}

export interface PlanDay {
  day: number;
  label: string;
  sprint: number | null;
  items: PlanItem[];
}

function EditForm({ sheet, item, day, onClose }: { sheet: number; item: PlanItem | null; day: number; onClose: () => void }) {
  const { pending, error, setError, run } = useRun();
  const form = useId();
  const fields = [
    { name: "title", label: "Name", value: item?.title, required: true, wide: true },
    { name: "link", label: "Link", value: item?.link, type: "url", wide: true },
    { name: "day", label: "Place in plan (day)", value: item?.day ?? day, type: "number", required: true },
    { name: "topic", label: "Topic", value: item?.topic },
    { name: "difficulty", label: "Difficulty", value: item?.difficulty },
    { name: "hint", label: "Hint", value: item?.hint },
  ];
  return (
    <form className="grid gap-3 rounded-2xl bg-mark-soft p-4 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const text = (name: string) => String(data.get(name) ?? "");
      run(async () => {
        const problem = await saveProblem(sheet, item?.id ?? null, {
          title: text("title"), day: Number(text("day")), link: text("link"),
          topic: text("topic"), difficulty: text("difficulty"), hint: text("hint"), doneBefore: data.has("doneBefore"),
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
      {(!item?.done || item.doneBefore) && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 sm:col-span-2">
          <input type="checkbox" name="doneBefore" defaultChecked={item?.doneBefore} className="size-5 accent-mark" />
          Already done outside this app. It counts as done, without XP.
        </label>
      )}
      {error && <p role="alert" className="text-sm text-danger sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn btn-main" disabled={pending}>Save</button>
        <button type="button" className="btn-text" disabled={pending} onClick={onClose}>Cancel</button>
        {item && !item.done && (
          <button type="button" className="btn-text ml-auto text-danger" disabled={pending} onClick={() => {
            if (!confirm(`Delete "${item.title}" from your plan?`)) return;
            run(async () => {
              // Day 0 holds the items that are in no sheet.
              const problem = await deleteProblem(item.day === 0 ? null : sheet, item.id);
              if (problem) setError(problem);
            });
          }}>Delete</button>
        )}
      </div>
    </form>
  );
}

const PAGE = 60;

function ItemRow({ sheet, item, place }: { sheet: number | null; item: PlanItem; place?: string }) {
  const [editing, setEditing] = useState(false);
  if (editing && sheet !== null) return <li className="py-2"><EditForm sheet={sheet} item={item} day={item.day} onClose={() => setEditing(false)} /></li>;
  return (
    <li data-subject={item.subject} className="flex items-center gap-3 py-1.5">
      <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-mark ${item.done ? "bg-mark text-surface" : "text-mark"}`}>
        {item.done ? "✓" : <SubjectIcon of={item.subject} className="size-4" />}
      </span>
      <span className="min-w-0 flex-1 break-words">
        {item.link ? <a href={item.link} target="_blank" rel="noreferrer" className="link font-semibold">{item.title}</a> : <span className="font-semibold">{item.title}</span>}
        <span className="block text-sm text-muted">{[place, item.lesson ? "Lesson" : "Problem", item.difficulty, item.topic?.replaceAll(" | ", ", "), item.done && "done"].filter(Boolean).join(" · ")}</span>
      </span>
      <BoardLink item={item.id} title={item.title} filled={item.board} className="btn-text shrink-0 gap-1.5" />
      {sheet !== null && <button className="btn-text shrink-0" aria-label={`Edit ${item.title}`} onClick={() => setEditing(true)}>Edit</button>}
    </li>
  );
}

function Meter({ done, total }: { done: number; total: number }) {
  return <span className="block h-1.5 w-full overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-mark" style={{ width: `${(done / total) * 100}%` }} /></span>;
}

const doneIn = (items: PlanItem[]) => items.filter((i) => i.done).length;

interface Props {
  /** The sheet that is open. Every change is made to this one. Null when none is left, and then only earlier items are listed. */
  sheet: number | null;
  days: PlanDay[];
  currentDay: number | null;
  subjects: { subject: Subject; done: number; total: number }[];
}

export function PlanList({ sheet, days, currentDay, subjects }: Props) {
  const { pending, error, run } = useRun();
  const [adding, setAdding] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [openDays, setOpenDays] = useState(() => new Set(currentDay === null ? [] : [currentDay]));
  const groups = useMemo(() => {
    const list: { sprint: number | null; days: PlanDay[] }[] = [];
    for (const d of days) {
      const last = list.at(-1);
      if (last && last.sprint === d.sprint && d.day !== 0 && last.days[0].day !== 0) last.days.push(d);
      else list.push({ sprint: d.sprint, days: [d] });
    }
    return list;
  }, [days]);
  const holding = (day: number) => groups.findIndex((g) => g.days.some((d) => d.day === day));
  const [openGroups, setOpenGroups] = useState(() => new Set(currentDay === null ? [0] : [holding(currentDay)]));

  // Finished days are history, so only days with open items can trade places.
  const movable = days.filter((d) => d.day > 0 && d.items.some((i) => !i.done));
  const stations = stationsOf(days.flatMap((d) => d.items.map((i) => ({ ...i, sprint: d.sprint }))), currentDay);
  const wanted = useDeferredValue(query.trim().toLowerCase());
  const searching = wanted !== "" || only !== null;
  const found = !searching ? [] : days.flatMap((d) => d.items
    .filter((i) => (only === null || i.subjectName === only) && (!wanted || `${i.title} ${i.topic ?? ""} ${i.difficulty ?? ""}`.toLowerCase().includes(wanted)))
    .map((i) => ({ item: i, place: d.label })));

  const flip = <T,>(set: Set<T>, value: T, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(value);
    else next.delete(value);
    return next;
  };
  const goTo = (day: number) => {
    setQuery("");
    setOnly(null);
    setOpenGroups((s) => flip(s, holding(day), true));
    setOpenDays((s) => flip(s, day, true));
    // Wait for the day to be drawn before moving to it.
    setTimeout(() => document.getElementById(`day-${day}`)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 60);
  };

  const dayBlock = (d: PlanDay) => {
    const at = movable.indexOf(d);
    const before = at < 0 ? undefined : movable[at - 1];
    const after = at < 0 ? undefined : movable[at + 1];
    const open = openDays.has(d.day);
    return (
      <details key={d.day} id={`day-${d.day}`} open={open} onToggle={(e) => { const on = e.currentTarget.open; if (on !== open) setOpenDays((s) => flip(s, d.day, on)); }} className="scroll-mt-4 border-t border-line first:border-t-0">
        <summary className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
          <span className="font-bold">{d.label}</span>
          <span className="flex gap-1">{subjectsIn(d.items).map((k) => <SubjectSign key={k} of={k} className="size-6 rounded-md" />)}</span>
          {d.day === currentDay && <span className="rounded-full bg-ink px-2.5 py-0.5 text-sm font-semibold text-surface">You are here</span>}
          <span className="ml-auto text-sm text-muted tabular-nums">{doneIn(d.items)} of {d.items.length}</span>
        </summary>
        {open && (
          <div className="pb-4">
            <ul>{d.items.map((i) => <ItemRow key={i.id} sheet={sheet} item={i} />)}</ul>
            {d.day > 0 && sheet !== null && (adding === d.day ? <EditForm sheet={sheet} item={null} day={d.day} onClose={() => setAdding(null)} /> : (
              <div className="flex flex-wrap gap-x-4 pt-1">
                <button className="btn-text" onClick={() => setAdding(d.day)}>Add an item</button>
                {before && <button className="btn-text" disabled={pending} onClick={() => run(() => swapDays(sheet, d.day, before.day))}>Swap with {before.label}</button>}
                {after && <button className="btn-text" disabled={pending} onClick={() => run(() => swapDays(sheet, d.day, after.day))}>Swap with {after.label}</button>}
              </div>
            ))}
          </div>
        )}
      </details>
    );
  };

  return (
    <div className="space-y-6">
      {stations.length > 1 && (
        <section className="card" aria-label="Map of your plan">
          <RouteMap stations={stations} onPick={goTo} />
          <p className="mt-4 text-sm text-muted">Each stop is one day{groups.some((g) => g.sprint !== null) ? ", and the small numbers mark the start of a sprint" : ""}. Pick a stop to open it.</p>
        </section>
      )}

      <div className="space-y-3">
        <input type="search" aria-label="Search your plan" placeholder="Search by name or topic" className="field rounded-full px-5" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        {subjects.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show one subject">
            {subjects.map(({ subject, done, total }) => (
              <button key={subject.name} data-subject={subject.key} aria-pressed={only === subject.name} onClick={() => { setOnly(only === subject.name ? null : subject.name); setLimit(PAGE); }}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full py-1.5 pr-4 pl-1.5 text-sm font-semibold ring-1 ring-inset ${only === subject.name ? "bg-fill text-white ring-transparent" : "bg-(--glass) ring-(--edge) hover:bg-(--glass-strong)"}`}>
                <SubjectSign of={subject.key} className="size-8 rounded-full" />{subject.short}<span className={`font-medium tabular-nums ${only === subject.name ? "" : "text-muted"}`}>{done}/{total}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {searching ? (
        <section className="card">
          <h2 className="h2" role="status">{found.length === 0 ? "Nothing matches" : `${found.length} found`}</h2>
          <ul className="mt-2">{found.slice(0, limit).map(({ item, place }) => <ItemRow key={item.id} sheet={sheet} item={item} place={place} />)}</ul>
          {found.length > limit && <button className="btn btn-quiet mt-3" onClick={() => setLimit(limit + PAGE)}>Show more</button>}
        </section>
      ) : groups.map((g, n) => {
        const items = g.days.flatMap((d) => d.items);
        // A plan without sprints is one plain list.
        if (g.sprint === null) return <section key={n} className="card py-2 sm:py-3">{g.days.map(dayBlock)}</section>;
        const open = openGroups.has(n);
        const first = g.days[0].day, last = g.days[g.days.length - 1].day;
        return (
          <details key={n} data-subject={subjectsIn(items)[0]} open={open} onToggle={(e) => { if (e.target !== e.currentTarget) return; const on = e.currentTarget.open; if (on !== open) setOpenGroups((s) => flip(s, n, on)); }} className="card py-3 sm:py-4">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="h2">Sprint {g.sprint}</span>
                <span className="order-last w-full text-sm text-muted sm:order-none sm:w-auto">{first === last ? `Day ${first}` : `Days ${first} to ${last}`}</span>
                <span className="flex gap-1">{subjectsIn(items).map((k) => <SubjectSign key={k} of={k} className="size-7" />)}</span>
                <span className="ml-auto text-sm font-semibold tabular-nums">{doneIn(items)} of {items.length}</span>
              </span>
              <span className="mt-3 block"><Meter done={doneIn(items)} total={items.length} /></span>
            </summary>
            {open && <div className="mt-3">{g.days.map(dayBlock)}</div>}
          </details>
        );
      })}
    </div>
  );
}

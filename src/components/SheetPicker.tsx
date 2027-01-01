"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteSheet, renameSheet, switchSheet } from "@/app/actions";
import { SHEET_NAME_MAX } from "@/lib/import/parse";
import { useRun } from "./hooks";

export interface SheetSummary {
  id: number;
  name: string;
  active: boolean;
  done: number;
  total: number;
}

/** The person's sheets. Opening one only shows it. Today follows the active one. */
export function SheetPicker({ sheets, open }: { sheets: SheetSummary[]; open: SheetSummary }) {
  const router = useRouter();
  const { pending, error, setError, run } = useRun();
  const [renaming, setRenaming] = useState(false);
  const report = async (result: Promise<string | null>) => {
    const problem = await result;
    if (problem) setError(problem);
    return !problem;
  };
  return (
    <section className="card space-y-4" aria-labelledby="sheets">
      <h2 id="sheets" className="h2">Your sheets</h2>
      <ul className="flex flex-wrap gap-2">
        {sheets.map((s) => (
          <li key={s.id} className="max-w-full">
            <Link href={`/plan?sheet=${s.id}`} aria-current={s.id === open.id ? "page" : undefined}
              className={`flex min-h-14 flex-col justify-center rounded-2xl px-4 py-2 ring-1 ring-inset ${s.id === open.id ? "bg-ink text-surface ring-transparent" : "bg-(--glass) ring-line hover:bg-(--glass-strong)"}`}>
              <span className="font-semibold wrap-anywhere">{s.name}</span>
              <span className={`text-sm tabular-nums ${s.id === open.id ? "" : "text-muted"}`}>{s.active && <strong>Active · </strong>}{s.done}/{s.total} done</span>
            </Link>
          </li>
        ))}
      </ul>
      {renaming ? (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name") ?? "");
          run(async () => {
            if (await report(renameSheet(open.id, name))) setRenaming(false);
          });
        }}>
          <div className="min-w-0 flex-1 basis-60">
            <label htmlFor="rename" className="label">Sheet name</label>
            <input id="rename" name="name" required maxLength={SHEET_NAME_MAX} defaultValue={open.name} className="field" />
          </div>
          <button className="btn btn-main" disabled={pending}>Save name</button>
          <button type="button" className="btn-text" disabled={pending} onClick={() => setRenaming(false)}>Cancel</button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {!open.active && <button className="btn btn-main" disabled={pending} onClick={() => run(async () => { await report(switchSheet(open.id)); })}>Make active</button>}
          <button className="btn-text" disabled={pending} onClick={() => setRenaming(true)}>Rename</button>
          {(!open.active || sheets.length === 1) && (
            <button className="btn-text text-danger" disabled={pending} onClick={() => {
              if (!confirm(`Delete the sheet "${open.name}"? Open items that are in no other sheet are deleted with it, except those with a board. Your results stay.`)) return;
              run(async () => {
                if (await report(deleteSheet(open.id))) router.push("/plan");
              });
            }}>Delete sheet</button>
          )}
        </div>
      )}
      {!open.active && <p className="text-sm text-muted">Today, reminders and the iPhone app follow the active sheet, not this one.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  );
}

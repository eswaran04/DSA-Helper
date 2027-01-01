"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { checkImport, saveImport } from "@/app/actions";
import { plural } from "@/lib/format";
import { buildRows, FIELDS, guessMapping, parseTable, progressColumns, SHEET_NAME_MAX, suggestName, type Field, type Mapping, type RowNote } from "@/lib/import/parse";
import { subjectOf } from "@/lib/subjects";
import { useRun } from "./hooks";

const FIELD_NAME: Record<Field, string> = {
  day: "Day", problem: "Name", link: "Link", topic: "Topic", difficulty: "Difficulty", hint: "Hint",
  subject: "Subject", sprint: "Sprint", done: "Already done",
};

type Check = Extract<Awaited<ReturnType<typeof checkImport>>, { ok: true }>;

function Notes({ title, notes }: { title: string; notes: RowNote[] }) {
  if (notes.length === 0) return null;
  return (
    <details className="rounded-xl bg-gold-soft p-3 text-sm" open={notes.length <= 5}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      <ul className="mt-2 max-h-52 space-y-1 overflow-auto">
        {notes.map((n) => <li key={`${n.row}-${n.message}`}>Row {n.row}: {n.message}</li>)}
      </ul>
    </details>
  );
}

const CHOICE = "btn btn-quiet has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-3 has-focus-visible:outline-mark";

export function ImportPanel({ startOpen, sheets }: { startOpen: boolean; sheets: { id: number; name: string }[] }) {
  const router = useRouter();
  const { pending, error, setError, run } = useRun();
  const [open, setOpen] = useState(startOpen);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Mapping | null>(null);
  const [noneMine, setNoneMine] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [into, setInto] = useState<number | null>(null);
  const [typedName, setTypedName] = useState<string | null>(null);
  const [activate, setActivate] = useState(true);
  const [check, setCheck] = useState<Check | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const table = useMemo(() => (text.trim() ? parseTable(text) : null), [text]);
  const mapping = useMemo(() => picked ?? (table ? guessMapping(table.headers) : {}), [picked, table]);
  const ready = mapping.day !== undefined && mapping.problem !== undefined;
  const parsed = useMemo(() => (table && ready ? buildRows(table.rows, mapping) : null), [table, ready, mapping]);
  // A shared sheet has a progress column per person. Only its owner can say which is theirs.
  const people = useMemo(() => (table ? progressColumns(table) : []), [table]);
  const mustChoose = people.length > 0 && mapping.done === undefined && !noneMine;
  const before = parsed?.rows.filter((r) => r.doneBefore).length ?? 0;
  const dayCount = parsed ? new Set(parsed.rows.map((r) => r.day)).size : 0;

  // Where the list goes: a sheet the person already has, or a new one.
  const updating = sheets.find((s) => s.id === into);
  const name = typedName ?? ((table && suggestName(table, fileName)) || (sheets.length === 0 ? "My plan" : `Sheet ${sheets.length + 1}`));
  const target = updating ? { sheet: updating.id } : { name, activate: sheets.length === 0 || activate };

  const change = (value: string, file: string | null = null) => {
    setText(value);
    setFileName(file);
    setTypedName(null);
    setInto(null);
    setActivate(true);
    setPicked(null);
    setNoneMine(false);
    setCheck(null);
    setSaved(null);
  };

  if (!open) {
    return (
      <div>
        <button className="btn btn-quiet" onClick={() => setOpen(true)}>Import a list</button>
        {saved && <p role="status" className="mt-3 rounded-2xl bg-mark-soft p-4">{saved}</p>}
      </div>
    );
  }

  return (
    <section className="card space-y-4">
      <div>
        <h2 className="h2">Import a list</h2>
        <p className="mt-1 text-sm text-muted">Copy the rows from your spreadsheet, header row included, and paste them here. Only the day and the name are needed. Days can be numbers or dates.</p>
      </div>
      <div>
        <label htmlFor="paste" className="label">Your list</label>
        <textarea id="paste" className="field font-mono text-sm" rows={6} value={text} onChange={(e) => change(e.target.value)}
          placeholder={"Day,Problem,Link,Topic,Difficulty\n1,Two Sum,https://leetcode.com/problems/two-sum,Arrays,Easy"} />
        <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-4 has-focus-visible:outline-2 has-focus-visible:outline-mark">
          Or choose a CSV file
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (/\.(xlsx?|numbers|pdf)$/i.test(file.name)) return setError("Save the sheet as CSV first, or copy and paste its rows.");
            if (file.size > 1_000_000) return setError("That file is over 1 MB. Check that it is your list.");
            setError(null);
            change(await file.text(), file.name);
          }} />
        </label>
      </div>

      {table && (
        <details open={!ready || undefined}>
          <summary className="cursor-pointer py-2 text-sm font-semibold">Check how your columns were matched</summary>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {FIELDS.map((f) => (
              <label key={f} className="text-sm">
                <span className="text-muted">{FIELD_NAME[f]}{f === "day" || f === "problem" ? " (needed)" : ""}</span>
                <select className="field mt-1" value={mapping[f] ?? ""} onChange={(e) => {
                  setCheck(null);
                  setPicked({ ...mapping, [f]: e.target.value === "" ? undefined : Number(e.target.value) });
                }}>
                  <option value="">Not in my list</option>
                  {table.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          {!ready && <p className="mt-2 text-sm text-danger">Choose which columns hold the day and the problem name. The first row must be the headers.</p>}
        </details>
      )}

      {parsed && people.length > 0 && (
        <fieldset className="rounded-2xl bg-mark-soft p-4">
          <legend className="float-left mb-1 w-full font-bold">Which column shows your progress?</legend>
          <p className="clear-both text-sm">What you already finished is ticked off, without XP, so the plan starts where you are.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[...people, null].map((i) => (
              <label key={i ?? "none"} className={CHOICE}>
                <input type="radio" name="mine" className="sr-only" checked={i === null ? noneMine : mapping.done === i} onChange={() => {
                  setCheck(null);
                  setNoneMine(i === null);
                  setPicked({ ...mapping, done: i ?? undefined });
                }} />
                {i === null ? "None of these" : table!.headers[i] || `Column ${i + 1}`}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {parsed && (
        <div className="space-y-3">
          <p><strong>{plural(parsed.rows.length, "item")}</strong> across <strong>{plural(dayCount, "day")}</strong> ready to import.{before > 0 && ` ${before} already done.`}</p>
          <Notes title={`${plural(parsed.errors.length, "row")} will be left out`} notes={parsed.errors} />
          <Notes title={`${plural(parsed.repeats.length, "repeat")} skipped, since reviews bring problems back for you`} notes={parsed.repeats} />
          {parsed.rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="text-muted"><tr>{["Day", "Name", "Subject", "Difficulty"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {parsed.rows.slice(0, 6).map((r) => (
                    <tr key={r.sort} className="border-t border-line">
                      <td className="whitespace-nowrap px-3 py-2">{r.dayLabel}</td><td className="px-3 py-2">{r.title}</td>
                      <td className="px-3 py-2">{subjectOf(r.subject).short}</td><td className="px-3 py-2">{r.difficulty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsed.rows.length > 6 && <p className="border-t border-line px-3 py-2 text-sm text-muted">And {parsed.rows.length - 6} more.</p>}
            </div>
          )}
        </div>
      )}

      {parsed && parsed.rows.length > 0 && (
        <div className="space-y-4">
          {sheets.length > 0 && (
            <fieldset>
              <legend className="label">Where should this list go?</legend>
              <div className="flex flex-wrap gap-2">
                {[null, ...sheets].map((s) => (
                  <label key={s?.id ?? "new"} className={`${CHOICE} max-w-full wrap-anywhere`}>
                    <input type="radio" name="into" className="sr-only" checked={(updating?.id ?? null) === (s?.id ?? null)} onChange={() => { setCheck(null); setInto(s?.id ?? null); }} />
                    {s ? `Update ${s.name}` : "New sheet"}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {updating ? <p className="text-sm text-muted">This list replaces what is in {updating.name}. Your results stay.</p> : (
            <>
              <div>
                <label htmlFor="sheet-name" className="label">Sheet name</label>
                <input id="sheet-name" className="field" maxLength={SHEET_NAME_MAX} value={name} onChange={(e) => { setCheck(null); setTypedName(e.target.value); }} />
              </div>
              {sheets.length > 0 && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 accent-mark" checked={activate} onChange={(e) => { setCheck(null); setActivate(e.target.checked); }} />
                  Make this the active sheet
                </label>
              )}
            </>
          )}
        </div>
      )}

      {check && (
        <div className="rounded-2xl bg-mark-soft p-4 text-sm" role="status">
          <p>{[plural(check.add, "new item"), check.shared > 0 && `${plural(check.shared, "item")} you already have`, updating && `${check.update} matched to what is in this sheet`].filter(Boolean).join(", ")}.</p>
          {check.leave > 0 && <p className="mt-1">{plural(check.leave, "item")} will leave this sheet and stay in another.</p>}
          {check.archive > 0 && <p className="mt-1">{plural(check.archive, "item")} with results or a board {check.archive === 1 ? "is not in this list. It is" : "are not in this list. They are"} kept.</p>}
          {check.remove.length > 0 && (
            <p className="mt-1"><strong>{plural(check.remove.length, "untouched item")} will be removed:</strong> {check.remove.slice(0, 5).join(", ")}{check.remove.length > 5 ? ` and ${check.remove.length - 5} more` : ""}.</p>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        {check ? (
          <button className="btn btn-main" disabled={pending} onClick={() => run(async () => {
            const n = parsed!.rows.length;
            const sheet = await saveImport(parsed!.rows, target);
            change("");
            setOpen(false);
            setSaved(`Imported ${plural(n, "item")}.`);
            router.push(`/plan?sheet=${sheet}`);
          })}>Import {plural(parsed!.rows.length, "item")}</button>
        ) : (
          <button className="btn btn-main" disabled={pending || !parsed?.rows.length || mustChoose} onClick={() => run(async () => {
            const r = await checkImport(parsed!.rows, target);
            if (r.ok) setCheck(r);
            else setError(r.message);
          })}>Check the list</button>
        )}
        <button className="btn-text" disabled={pending} onClick={() => { change(""); setError(null); setOpen(false); }}>Cancel</button>
      </div>
    </section>
  );
}

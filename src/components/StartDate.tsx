"use client";

import { useState } from "react";
import { setStartDate } from "@/app/actions";
import { useRun } from "./hooks";

export function StartDate({ value }: { value: string }) {
  const { pending, error, setError, run } = useRun();
  const [date, setDate] = useState(value);
  const [saved, setSaved] = useState(false);
  return (
    <form className="card" onSubmit={(e) => {
      e.preventDefault();
      run(async () => {
        const problem = await setStartDate(date);
        if (problem) setError(problem);
        else setSaved(true);
      });
    }}>
      <label htmlFor="start" className="text-lg font-semibold font-display">Start date</label>
      <p className="mt-1 text-sm text-muted">Studying and reminders begin on this day. Changing it never removes progress.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input id="start" type="date" required className="field max-w-48" value={date} onChange={(e) => { setDate(e.target.value); setSaved(false); }} />
        <button className="btn btn-quiet" disabled={pending || date === value}>Save</button>
      </div>
      {saved && <p role="status" className="mt-2 text-sm">Saved.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </form>
  );
}

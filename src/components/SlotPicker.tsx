"use client";

import { pickSlot } from "@/app/actions";
import { SLOTS, type Slot } from "@/lib/push/decide";
import { useRun } from "./hooks";

export function SlotPicker({ slot, hasReminders }: { slot: Slot | null; hasReminders: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <section className="card">
      <h2 className="text-lg font-semibold">{slot ? `You planned ${SLOTS.find((s) => s.id === slot)!.label}` : "Not now? Pick a time"}</h2>
      <p className="mt-1 text-sm text-muted">{hasReminders ? "You get a reminder about 15 minutes before." : "Turn on reminders in Settings to get a nudge before it."}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {SLOTS.map((s) => (
          <button key={s.id} aria-pressed={slot === s.id} disabled={pending} onClick={() => run(() => pickSlot(s.id))}
            className={`btn border ${slot === s.id ? "border-pine bg-pine-soft" : "border-line bg-surface hover:bg-bg"}`}>
            {s.label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}

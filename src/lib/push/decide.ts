export const PUSH_KINDS = ["morning", "afternoon", "evening", "risk", "night"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export type Slot = "afternoon" | "evening" | "night";

export const SLOTS: { id: Slot; label: string }[] = [
  { id: "afternoon", label: "1:30 pm" },
  { id: "evening", label: "7:30 pm" },
  { id: "night", label: "10:30 pm" },
];

export interface PushContext {
  /** The start date has been reached. */
  started: boolean;
  /** Today already counts for the streak. */
  done: boolean;
  /** A session is running now. */
  studying: boolean;
  slot: Slot | null;
  streak: number;
  totalDays: number;
  nextTitle: string | null;
}

export interface PushMessage {
  title: string;
  body: string;
}

/** Decides what a scheduled push says, or null to stay quiet. */
export function decide(kind: PushKind, c: PushContext): PushMessage | null {
  if (!c.started || c.done || c.studying) return null;
  const next = c.nextTitle ? `Up next: ${c.nextTitle}.` : "Your plan is ready.";

  if (kind === "morning") return { title: "When will you study today?", body: `${next} Tap to pick a time.` };
  if (kind === "risk") {
    if (c.slot === "night") return null;
    return c.streak > 0
      ? { title: `Your ${c.streak}-day streak is still open`, body: "10 minutes or 1 problem keeps it." }
      : { title: "10 minutes is enough today", body: `You have shown up on ${c.totalDays} ${c.totalDays === 1 ? "day" : "days"} so far. ${next}` };
  }
  if (c.slot !== kind) return null;
  const time = SLOTS.find((s) => s.id === kind)!.label;
  return { title: `You planned to start at ${time}`, body: next };
}

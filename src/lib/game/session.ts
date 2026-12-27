import { studyDate } from "./studyDay";

/** Past this, a timer was probably left running. */
export const LONG_SESSION_MIN = 90;

export const isLong = (startedAt: Date, now: Date) => now.getTime() - startedAt.getTime() > LONG_SESSION_MIN * 60_000;

/** Left running since an earlier study day. A session that only just crossed 3 am is still live. */
export const isStale = (s: { startedAt: Date; studyDate: string }, now: Date) =>
  s.studyDate < studyDate(now) && isLong(s.startedAt, now);

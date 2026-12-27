export type Outcome = "alone" | "hint" | "stuck";

/** One logged result. At most one per problem per study day. */
export interface Attempt {
  problemId: number;
  /** Study day, YYYY-MM-DD. */
  studyDate: string;
  outcome: Outcome;
  confidence: number;
  /** True when this attempt finished the last open problem of its plan day. */
  completedSet: boolean;
}

/** A finished study session. */
export interface Session {
  studyDate: string;
  minutes: number;
}

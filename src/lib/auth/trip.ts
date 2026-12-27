export const TRIP_COOKIE = "tracker_google_trip";
export const TRIP_SECONDS = 600;

/** Reasons a login can fail, as shown on the login page. */
export const PROBLEMS = {
  closed: "New sign-ups are closed. Ask the owner to open them, then try again.",
  blocked: "This account has been blocked by the owner.",
  unverified: "Google has not verified this email address yet. Verify it with Google, then try again.",
  cancelled: "Google login was cancelled.",
  failed: "Google login did not finish. Please try again.",
} as const;
export type Problem = keyof typeof PROBLEMS;

// Stops a production build that would only show an error page. Prints names, never values.
const atLeast = (min) => [(v) => v.length >= min, `is too short. Use at least ${min} characters.`];
const matches = (pattern, hint) => [(v) => pattern.test(v), hint];
const RULES = {
  GOOGLE_CLIENT_ID: matches(/^\S+\.apps\.googleusercontent\.com$/, "should end in .apps.googleusercontent.com."),
  GOOGLE_CLIENT_SECRET: atLeast(10),
  OWNER_EMAIL: matches(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "should be one email address."),
  APP_URL: matches(/^https:\/\/[^/\s]+$/, "should start with https:// and have no slash at the end."),
  SESSION_SECRET: atLeast(32),
  CRON_SECRET: atLeast(16),
  VAPID_PUBLIC_KEY: atLeast(1),
  VAPID_PRIVATE_KEY: atLeast(1),
  DATABASE_URL: atLeast(1),
};

if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") process.exit(0);

const problems = Object.entries(RULES).flatMap(([name, [ok, hint]]) => {
  const value = process.env[name]?.trim() ?? "";
  if (!value) return [`${name} is missing or empty.`];
  return ok(value) ? [] : [`${name} ${hint}`];
});
if (process.env.TEST_OIDC_ISSUER) problems.push("TEST_OIDC_ISSUER is only for tests. Remove it.");
if (problems.length > 0) {
  console.error(`Fix these settings, then deploy again:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}

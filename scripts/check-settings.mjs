// Stops a production build that would only show an error page. Prints names, never values.
const RULES = { APP_PASSPHRASE: 8, SESSION_SECRET: 32, CRON_SECRET: 16, VAPID_PUBLIC_KEY: 1, VAPID_PRIVATE_KEY: 1, DATABASE_URL: 1 };

if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") process.exit(0);

const problems = Object.entries(RULES).flatMap(([name, min]) => {
  const length = process.env[name]?.length ?? 0;
  if (length === 0) return [`${name} is missing or empty.`];
  return length < min ? [`${name} is too short. Use at least ${min} characters.`] : [];
});
if (problems.length > 0) {
  console.error(`Fix these settings, then deploy again:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}

@AGENTS.md

# DSA tracker

Single-user habit tracker for daily DSA practice. Spec: `docs/superpowers/specs/2026-12-27-dsa-tracker-design.md`.

## Commands

- `npm run dev`: local app. Uses PGlite in `.data/` when `DATABASE_URL` is not set.
- `npm test`, `npm run typecheck`, `npm run lint`: independent, so run them side by side.
- `npx vitest run tests/unit/streak.test.ts`: one test file.
- `npm run test:e2e`: production build plus Playwright against a throwaway Postgres.
- `npm run db:generate -- --name <name>`: new migration after editing `src/db/schema.ts`.

## How it fits together

- `src/lib/game/` holds the rules as pure functions. Streak, freezes, XP, levels, badges and reviews are always calculated from `attempts` and `sessions`, never stored.
- `src/lib/overview.ts` combines those rules into what the screens show. Pages get it through `getOverview()` in `src/lib/data.ts`, which checks the login first.
- `src/db/store.ts` is the only place that queries the database. Writes that read first take one advisory lock.
- `src/app/actions.ts` holds every server action. Each one must check the login and validate its input, because actions are public endpoints.
- `src/lib/push/run.ts` handles a scheduled push. `vercel.json` sets the times in UTC, and a repeated call must send nothing.

## Rules that are easy to break

- Get today's date only from `studyDate()`. The day runs from 3 am to 3 am India time.
- `attempts.completed_set` is saved when the result is logged, so later plan edits cannot take XP away.
- Never delete a problem that has attempts. An import moves it to day 0, shown as "Earlier".

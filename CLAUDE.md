@AGENTS.md

# DSA tracker

Habit tracker for daily interview prep: DSA problems, plus lessons on operating systems, networks, databases and design. People log in with Google and each has a private plan. Specs: `docs/superpowers/specs/`.

## Commands

- `npm run dev`: local app. Uses PGlite in `.data/` when `DATABASE_URL` is not set.
- `npm test`, `npm run typecheck`, `npm run lint`: independent, so run them side by side.
- `npx vitest run tests/unit/streak.test.ts`: one test file.
- `npm run test:e2e`: production build plus Playwright against a throwaway Postgres and a stand-in Google.
- `npm run db:generate -- --name <name>`: new migration after editing `src/db/schema.ts`.

## How it fits together

- `src/lib/game/` holds the rules as pure functions. Streak, freezes, XP, levels, badges and reviews are always calculated from `attempts` and `sessions`, never stored.
- `src/lib/overview.ts` combines those rules into what the screens show. Pages get it through `getOverview()` in `src/lib/data.ts`, which checks the login first.
- `src/db/store.ts` holds every query on a person's own data, and `src/db/accounts.ts` holds users, logins and sign-ups. Writes that read first take that person's advisory lock.
- `src/lib/auth/` handles Google login. `requireUser()` gives the person, `requireOwner()` guards owner tools.
- `src/app/api/status/route.ts` tells the iPhone app whether today is done. `src/lib/phoneStatus.ts` holds the rules. The app logs in through the same Google flow (`src/lib/auth/appCode.ts`) and sends its login as a bearer token.
- `src/app/actions.ts` holds every server action. Each one must check the login and validate its input, because actions are public endpoints.
- `src/lib/subjects.ts` turns a list's subject into a colour key and tells lessons from problems. `src/lib/stations.ts` groups the plan into the stops of the map.
- `src/app/globals.css` holds the colours. Put `data-subject` on an element, then use `bg-fill` under white text and `mark` for lines and icons on the page. Use `card` or `glass` for surfaces and `panel` for the coloured one.
- `src/lib/push/run.ts` handles a scheduled push, one person at a time. `vercel.json` sets the times in UTC, and a repeated call must send nothing.

## Rules that are easy to break

- Every store function takes the user's ID and filters by it. Take that ID only from `requireUser()`, or from `findLogin()` in routes for the app, never from the browser.
- `drizzle/0001_accounts.sql` is written by hand to keep existing rows. Do not regenerate it.
- Get today's date only from `studyDate()`. The day runs from 3 am to 3 am India time.
- `attempts.completed_set` is saved when the result is logged, so later plan edits cannot take XP away.
- `problems.done_before` marks work finished outside the app. It counts as done but earns no XP and keeps no streak.
- A shared list can have a progress column per person. Always ask which one is theirs, and never guess.
- Never delete a problem that has attempts. An import moves it to day 0, shown as "Earlier".

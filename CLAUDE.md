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
- `problems` is a person's library, with one row per item however many sheets hold it. `sheet_items` gives an item its place in a sheet. `src/lib/sheets.ts` puts the two together. `loadAll()` returns the library as `items` and the active sheet as `problems`.
- `src/lib/auth/` handles Google login. `requireUser()` gives the person, `requireOwner()` guards owner tools.
- `src/app/api/status/route.ts` tells the iPhone app whether today is done. `src/lib/phoneStatus.ts` holds the rules. The app logs in through the same Google flow (`src/lib/auth/appCode.ts`) and sends its login as a bearer token.
- `src/app/actions.ts` holds every server action. Each one must check the login and validate its input, because actions are public endpoints.
- `src/lib/subjects.ts` turns a list's subject into a colour key and tells lessons from problems. `src/lib/stations.ts` groups the plan into the stops of the map.
- `src/app/globals.css` holds the colours. Put `data-subject` on an element, then use `bg-fill` under white text and `mark` for lines and icons on the page. Use `card` or `glass` for surfaces and `panel` for the coloured one.
- `src/db/boards.ts` holds every query on boards and their images. The browser reaches them through `src/app/api/board/`, not through server actions.
- `src/lib/board/saver.ts` decides when a board is saved, tried again or asked about, and knows nothing of React or Excalidraw. `src/lib/board/session.ts` keeps a board that is not saved yet alive after its screen is left.
- `src/components/BoardCanvas.tsx` is the only file that may import Excalidraw. It loads in the browser only, so the other screens do not carry its weight.
- `src/lib/push/run.ts` handles a scheduled push, one person at a time. `vercel.json` sets the times in UTC, and a repeated call must send nothing.

## Rules that are easy to break

- Every store function takes the user's ID and filters by it. Take that ID only from `requireUser()`, or from `findLogin()` in routes for the app, never from the browser.
- `drizzle/0001_accounts.sql` and `drizzle/0003_sheets.sql` are edited by hand to keep existing rows. Do not regenerate them.
- Get today's date only from `studyDate()`. The day runs from 3 am to 3 am India time.
- `attempts.completed_set` is saved when the result is logged, so later plan edits cannot take XP away.
- `problems.done_before` marks work finished outside the app. It counts as done but earns no XP and keeps no streak.
- A shared list can have a progress column per person. Always ask which one is theirs, and never guess.
- Never delete a problem that has attempts or a board. An import takes it out of the sheet, and an item in no sheet is shown as "Earlier".
- Exactly one sheet is active. Today, reminders and the iPhone app read only that one. Progress, topics and badges count the whole library, so switching sheets never changes them.
- `day`, `day_label`, `sort` and `sprint` on `problems` are left from before sheets. Read them from `sheet_items`.
- A board's version is made in the browser, and a save must name the version it was based on. That is how the server notices a change from another device, so never save without it.
- `loadAll()` returns only the IDs of items with a board. A drawing can be 4 MB, so never load drawings with the rest.
- `boards.elements` is `json`, not `jsonb`. `jsonb` refuses null characters and half emojis, which pasted text can contain.

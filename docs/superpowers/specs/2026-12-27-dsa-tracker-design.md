# DSA daily tracker: design and build plan

This file is both the design spec and the implementation plan. Approving it approves both.

## Context

You start DSA prep on 1 January 2027, 1 hour a day, from your own day-by-day problem list. Past study habits broke in four ways, and each one gets a specific answer in the app:

| What broke it | What the app does |
|---|---|
| Missed a day, then quit | Streak freezes apply automatically. The plan shifts, so there is never a backlog. "Total days shown up" never goes down. |
| Got stuck, felt dumb | "Stuck" is a valid result that earns XP. The problem comes back later, and solving it then is celebrated. |
| Hard to start | One Today screen with one Start button. Ten minutes is enough to keep the streak. Push reminders. |
| Bored or lost track | Levels, topic map, badges, one weekly challenge. |

**Success:** you are still showing up months later. Problem count is secondary.

**Decided:** single user, laptop and phone in sync, list imported inside the app, push reminders, study time varies.

## Stack

- One Next.js (App Router) + TypeScript + Tailwind app on Vercel's free plan.
- Neon Postgres (free) with Drizzle. Chosen over Supabase, which pauses free projects after 1 week of inactivity and would be down exactly when you return from a break.
- `web-push` for notifications. Vitest for logic, Playwright for the main flow. PGlite as the local and test database, so development needs no account.
- Login is one passphrase stored as an env var, plus a signed httpOnly cookie and a limit on failed attempts. No signup. The manifest, service worker and cron routes skip the login check; cron routes check `CRON_SECRET`.

## Rules

**Study day.** Calculated on the server in Asia/Kolkata. The day ends at 3 am, so finishing at 1 am counts for the evening before.

**Keeping the streak.** A day counts with 10 minutes of study or 1 problem attempted. A *full day* is 60 minutes or the whole day's set, and earns a bonus.

**Freezes.** You start with 1, earn 1 for every 7 days studied in a streak, and hold at most 2. They apply automatically to missed days, which keep the streak without adding to it. If a gap is longer than your freezes cover, the streak resets and the freezes are kept.

**Plan order.** Plan days are a sequence, not calendar dates. The current plan day is the first one with an unattempted problem. If a day is half done, the rest comes first tomorrow. After finishing a day's set, an optional "Keep going" button opens the next one.

**Problem results.** Solved alone, solved with a hint, or stuck / read the solution. All three complete the problem. You also give a 1–5 confidence rating and an optional note.

**When stuck.** A timed ladder shows during a problem:
1. At 10 min: restate it and try a small example.
2. At 20 min: write the brute force.
3. At 30 min: name the likely pattern, and show the `hint` column if your list has one.
4. At 40 min: read the solution, guilt-free, and log it as stuck.

**Reviews.** Stuck problems return after 3, 7 and 21 days; hint-solved ones return after 7. Today shows at most 1 review, to protect the hour.

**XP.** Never lost.

| Event | XP |
|---|---|
| Each minute studied (max 90 a day) | 1 |
| Any attempt | 20 |
| Solved alone / with a hint | +15 / +5 |
| Solving alone a problem you were once stuck on | +25 |
| Full day | +30 |
| First day back after a broken streak | +30 |

Going from level L to L+1 costs 100 × L XP. A problem earns attempt XP once per study day.

**Timer.** The start time is saved on the server, so closing the tab or locking the phone is safe. If a session has run over 90 minutes, the app asks how long you really studied.

**Before the start date** (a setting, default 1 January 2027): Today shows a countdown and a setup checklist.

## Screens

1. **Today:** streak, freezes, total days, today's problems with links, one review, Start button, stuck ladder, result form.
2. **Progress:** level, year heatmap, topic map, confidence trend, "once stuck, now solved" wall, badges, weekly challenge.
3. **Plan:** import, full list, edit or reorder.
4. **Settings:** reminders, test push, start date, export all data as JSON.

## Import

- Upload CSV or paste from a spreadsheet. Only `day` and `problem` are required. `link`, `topic`, `difficulty` and `hint` are optional.
- `day` may be a number or a date; either is used only for order.
- A preview lets you match columns and shows row errors before anything is saved.
- Re-importing matches by link, then by normalised title. It never deletes a problem that has attempts. Only `http(s)` links are accepted.

## Push reminders

**Changed during the build.** The plan used Vercel Cron Jobs, which arrive anywhere within an hour on the free plan. Vercel's newer Schedules feature (beta) arrives within about 15 minutes, never early, so the app uses that instead.

| Push | Schedule (UTC) | Arrives (IST) | Sent when |
|---|---|---|---|
| Pick your time | `30 1 * * *` | from 7:00 am | Today is still open |
| Afternoon slot, 1:30 pm | `45 7 * * *` | from 1:15 pm | You picked it and aren't done |
| Evening slot, 7:30 pm | `45 13 * * *` | from 7:15 pm | You picked it and aren't done |
| Streak at risk | `30 15 * * *` | from 9:00 pm | Not done, and night slot not picked |
| Night slot, 10:30 pm | `45 16 * * *` | from 10:15 pm | You picked it and aren't done |

- The morning push opens Today, where one tap picks a slot or "now".
- Vercel can skip or repeat a run and does not retry, so push is best effort. A unique `(study_date, kind)` record prevents double sends.
- Permission is requested from a button. iPhone needs the app added to the home screen first, and Settings shows the steps. Subscriptions that return 404 or 410 are deleted.

## Data and code layout

Tables: `problems` (each row holds its plan day), `attempts`, `sessions`, `daily_choices`, `push_subscriptions`, `push_log`, `settings`, `login_attempts`.

Streak, freezes, XP, levels, badges and due reviews are **calculated** from attempts and sessions, never stored. Two devices therefore can't disagree or double count.

```
src/lib/game/     studyDay, streak, xp, schedule, reviews, badges, challenge (pure functions)
src/lib/import/   parse, map, merge
src/lib/push/     send, decide
src/lib/auth.ts   src/db/schema.ts
src/app/          today, progress, plan, settings, login, api/cron/[kind]
public/sw.js      src/app/manifest.ts      vercel.json
```

## Build order

Logic is written test-first. Each phase ends deployed and usable.

**Phase 1: usable by 1 January**
1. `git init`, scaffold, save this spec to `docs/superpowers/specs/2026-12-27-dsa-tracker-design.md`, generate `CLAUDE.md` with `/init`.
2. Database schema, then `studyDay`, `streak`, `xp`, `schedule`, `reviews` with tests.
3. Login, import with preview, Plan screen.
4. Today screen: timer, stuck ladder, results, reviews, pre-start state.
5. Settings with start date and export. Deploy.

**Phase 2: push**

6. Manifest, service worker, subscribe and test push, cron routes, slot picker.

**Phase 3: variety**

7. Progress screen: heatmap, topic map, wins wall, badges, weekly challenge.

**Left out:** other users, leaderboards, in-app code editor, LeetCode sync, AI hints.

## What you need to do

- Log in to Vercel (a personal account is best) and add Neon from its Marketplace.
- Choose the passphrase. I generate the other secrets and give you the commands to set them.
- Approve the deploy, and any GitHub push, when I ask.
- Import your list, and turn on notifications on your phone.

## Verification

- **Unit tests:**
  - Study day at 11:59 pm, 2:59 am and 3:01 am IST.
  - A missed day with and without a freeze, and a gap longer than the freezes.
  - A half-done day carrying over, and duplicate submissions.
  - Re-import keeping progress, and bad import rows.
- **Playwright, laptop and phone sizes:** log in, import a sample list, start the timer, log a stuck problem, see XP and streak change, see the review appear 3 days later.
- **Cron route:** returns 401 without the secret; two calls send one push.
- **Production:** log in on laptop and phone, log a problem on one and see it on the other, receive a real test push on the phone.

# Several sheets, one active

Each person has one plan today, and importing a list overwrites it. This change lets a person keep several sheets and choose which one they are studying. The first use is adding `new_yr.csv` as a second sheet and making it the active one, without losing the current plan.

## What was decided

- A sheet is one imported list. The CSV's own `sheet` column is not used.
- Exactly one sheet is active. Today, reminders and the iPhone app follow it. The person can switch at any time on the Plan page.
- Progress is shared. An item finished in one sheet is done in every sheet that holds it.
- Streak, XP, freezes, badges, reviews and the start date belong to the person, not to a sheet.
- The iPhone app does not change, and `GET /api/status` keeps its shape.

Measured on a local copy of the plan, which may be older than the live one: `new_yr.csv` has 997 items over 383 days and reads without errors. 830 of them match the current plan, all by link.

## Data

`problems` becomes the person's library, with one row per item. Results still point at it, which is what makes progress shared.

| Table | Columns | Rules |
|---|---|---|
| `sheets` (new) | `id`, `user_id`, `name`, `active`, `created_at` | At most one active sheet per person, by a partial unique index like `sessions_one_active`. Unique on (`user_id`, `id`). |
| `sheet_items` (new) | `user_id`, `sheet_id`, `problem_id`, `day`, `day_label`, `sort`, `sprint` | Primary key (`sheet_id`, `problem_id`). Both links are composite with `user_id`, like `attempts_own_problem`, so the database refuses links between two people. Deleting a sheet deletes its placements. Deleting a library item that still has one is refused. |
| `attempts` | `completed_sheet_id` (new, nullable) | The sheet whose day this result finished, saved with `completed_set`. Cleared if that sheet is deleted. |
| `problems` | `day`, `day_label`, `sort` become nullable | The four placement columns, `sprint` included, are no longer read or written. A later migration drops them. |

An item in no sheet is shown as "Earlier", in a group at the end of the Plan page, whichever sheet is open. This replaces day 0. Sheet totals leave these items out. Giving one a day adds it to the open sheet. If its only result is undone, it stays there as not done, and can be deleted or given a day.

**Migration 0003**

1. Create the two tables.
2. Give each person who has problems one active sheet named "My plan".
3. Copy every problem with `day > 0` into it. Day 0 rows get no placement, so they stay under "Earlier".
4. Relax the old columns and add `completed_sheet_id`. Older results keep it empty.

`scripts/migrate.mjs` runs before the new code is live, so for a moment the old code runs on the new tables. That works, because nothing it reads is removed.

**Alternatives not taken**

- A `sheet_id` on `problems`: it would copy the 830 shared items and split their results.
- Merging every list into one plan: a sheet could then not be switched, updated or removed by itself.

## Rules

**Today.** `todayView()` receives only the active sheet's items. One rule changes: a day finished today counts only when it comes before the first day that is still open. Without this, finishing an item in sheet A could show "Day 40 is done" in sheet B after a switch.

**Logging a result.** The item only has to be in the person's library, so a review from another sheet can be logged. `completed_set` is true when the item is in the active sheet and was the last open one on its day there. The next item for the timer also comes from the active sheet.

**Undoing a result.** This clears `completed_set` on a result from today only if the undone item shares that result's day in the sheet saved in `completed_sheet_id`. When that is empty, the active sheet is used. Two simpler rules fail. Looking in every sheet can reopen a day that is still finished, because sheets group the same items differently. Looking only in the active sheet keeps a day finished after a switch when it no longer is.

**Switching**

- The old sheet is made inactive before the new one is made active, in two statements under the person's lock, so the unique index never sees two.
- Results, streak and XP do not change. A running timer keeps running, but lets go of its current item.
- If today's set was already finished, the day stays done and the phone stays open. The new sheet's day is shown as open and can be started early.
- If it was not finished, the new sheet's current day is what has to be finished.
- Items already finished elsewhere are skipped, so a new sheet starts at its first day with open work.

**Importing into a sheet**

- The target is a new sheet or one of the person's own. A person's first sheet becomes active automatically.
- A row matches an item in the library by link. It matches by title only if either side has no link, or the item is in no sheet but the one being updated. Two sheets can therefore hold different items with the same name.
- When several items share a link or a name, the one already in the target sheet wins. Otherwise an import could take another sheet's item and drop its own.
- A matched item takes the list's details, and blank cells never wipe what is known.
- If the list has a progress column, it decides what was done before. For an item that is also in another sheet it can tick, but not untick.
- An item missing from the new list leaves only the target sheet. It is deleted from the library only if no other sheet holds it, it has no results and it is not marked done before.

**Editing.** Adding, moving and swapping affect only the sheet on screen. Changing a name, link, topic, difficulty, hint or "already done" changes the item everywhere. Deleting removes the item from that sheet, under the same library rule as an import. An item with results still cannot be deleted.

**Deleting a sheet.** The active sheet cannot be deleted unless it is the only one. Items with results stay in the history.

## Screens

- **Plan:** a row of sheets above the map, each with its name, progress and an "Active" mark. Picking one opens it at `/plan?sheet=<id>` without making it active. An open sheet offers "Make active", "Rename" and "Delete". An unknown ID, or another person's, shows the active sheet. "You are here" appears only on the active sheet. The map, the subject buttons and "x of y done" count the open sheet.
- **Import:** a first choice between "New sheet" and updating an existing one. A new sheet asks for a name of up to 60 characters, filled in from the `plan` column when every row has the same value, then from the file name. "Make this the active sheet" is ticked. The check before saving says how many items are new, already known or leaving the sheet.
- **Today:** the place line includes the sheet's name when there is more than one. A review from another sheet shows its subject but no sprint or day. The route shown before the start date is the active sheet's. When the active sheet is finished and another is not, the panel links to Plan to switch.
- **Progress:** subjects and topics count each item once across the whole library, so switching never changes a badge.

## Code

| File | Change |
|---|---|
| `src/db/schema.ts`, `drizzle/0003_sheets.sql` | The tables and the copy described above. |
| `src/db/store.ts` | `loadAll()` returns the library, the sheets and their placements. `logAttempt`, `undoAttempt`, `previewImport`, `applyImport`, `saveProblem`, `deleteProblem`, `swapDays` and `exportAll` follow the rules above. New: `switchSheet`, `renameSheet`, `deleteSheet`. All writes take the person's lock. |
| `src/lib/import/merge.ts`, `parse.ts` | Matching by library and target sheet. Reading the suggested name. |
| `src/lib/game/schedule.ts` | The finished-day rule. |
| `src/lib/overview.ts` | Today from the active sheet. `byId`, `done`, reviews, subjects and topics from the library. |
| `src/app/actions.ts` | A checked sheet ID on import and plan actions, and the three new actions. |
| Plan, Today and Progress pages, `ImportPanel`, `PlanList`, new `SheetPicker` | The screens above. |
| `README.md`, `CLAUDE.md` | How sheets work. The day 0 rule in `CLAUDE.md` is replaced. |

`phoneStatus.ts` and the reminders need no rule of their own, because both read `buildOverview()`.

## Tests

- **Migration:** every placement is copied, day 0 rows are not, each person gets one active sheet, and the database refuses links between two people and a second active sheet.
- **Store:** an item finished in A is done in B; importing into A leaves B alone; a dropped item survives while another sheet or a result needs it; a review from an inactive sheet can be logged; undoing an item of a finished day after a switch reopens that day; undoing an item that only shares a day with it in another sheet does not; an import prefers the target sheet's own item when two share a name or a link.
- **Rules:** finishing A and switching to B never shows a later day of B as done.
- **Phone status:** it follows the active sheet, and stays `done` after a switch on a finished day. The current tests pass with the same response shape.
- **Isolation:** another person's sheet ID is refused by every store function that takes one.
- **Browser:** import `new_yr.csv`-style rows as a new sheet, see Today change, switch back, and see the shared item still done.

## Going live

Each step that touches the live site needs a yes first.

1. Download a backup in Settings, and make a Neon branch of the production database.
2. Deploy. Do not import or edit the plan while it runs, because changes made by the old code after the copy would not reach the new tables.
3. Check that the current plan is there as "My plan", with its results and streak.
4. Import `new_yr.csv` as a new sheet with "Make this the active sheet" ticked.
5. Check that the site and the iPhone app show the same set. With nothing finished yet, that is Selection Sort, Bubble Sort and Insertion Sorting.

Going back to the old code is clean until something is imported or edited with the new code. After that, going back means restoring the Neon branch.

## Left out

- Several active sheets at once.
- The `est_min`, `actual_min`, `date` and `status` columns of `new_yr.csv`. Order comes from `day`.
- Matching a hand-added item to the library. "Add an item" always makes a new one.

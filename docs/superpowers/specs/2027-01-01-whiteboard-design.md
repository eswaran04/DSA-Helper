# A whiteboard for each item

Notes today are one line of text, saved with a result. This change gives every problem and lesson an endless whiteboard for working through the problem or its solution, with pasted images, saved as you draw.

It builds on the sheets change (`2027-01-01-multi-sheet-design.md`), whose tables and import rules it uses.

## What was decided

- Each item has one board. An item in two sheets has the same board in both. Lessons have one too.
- Boards open full screen on the website, from Today and Plan, before or after a result is logged. The iPhone app does not change, and `GET /api/status` keeps its shape.
- Images can be pasted, dropped or picked. They are kept in the database, in their own table.
- An item with a board is never deleted by an import or with a sheet.
- Boards never affect XP, streak, freezes, badges, reviews or whether a day is done.
- The canvas is Excalidraw 0.18.1 (MIT). It accepts React 19 and has a pen, shapes, arrows, text, an eraser and touch support.

**Alternatives not taken**

- Images in Vercel Blob: keeps the database small, but adds a second service, a token, and separate cleanup and backup. Moving there later does not change the boards.
- Images inside the drawing: every save would send every image again and soon pass Vercel's 4.5 MB request limit.
- A board per sheet: it would split the notes on one problem.

## Data

Migration `0004` only adds two tables.

| Table | Columns | Rules |
|---|---|---|
| `boards` | `user_id`, `problem_id`, `version`, `elements` (json), `background`, `updated_at` | Primary key `problem_id`. Composite link with `user_id` to `problems`, like `attempts_own_problem`, so the database refuses a board on another person's item. Deleting an item that has a board is refused. |
| `board_images` | `user_id`, `problem_id`, `file_id`, `mime_type`, `bytes` (bytea), `created_at` | Primary key (`problem_id`, `file_id`). The same composite link, but deleting the item deletes its images, so an upload that never reached a board cannot block anything. |

- `version` is a new random ID on every save, made by the browser. A counter would start again after a board is cleared, and an old tab could then overwrite a newer board without noticing. Because the browser makes it, a tab can recognise its own save when the answer to it got lost.
- `elements` holds only what is on the board, not what was deleted. It is `json`, because `jsonb` refuses null characters and half emojis, which pasted text can contain.
- `file_id` is Excalidraw's own ID for the image, a hash of its contents. Pasting the same image twice on a board stores it once.
- Opening a board creates nothing. Saving an empty board deletes its row and its images, so a glance or a cleared board does not keep an item forever.

## Saving and loading

All routes check the login with `currentUser()` and answer 401 without one. An item that does not exist, or is another person's, is 404.

| Route | What it does |
|---|---|
| `GET /api/board/[problem]` | Returns `version`, `elements` and `background`, all empty for a new board. With `?have=<version>` it answers 204 when nothing is newer. |
| `PUT /api/board/[problem]` | Takes `base` (the version the browser started from), the new `version`, `elements` and `background`. Returns the version now stored, which is `null` once the board is empty. |
| `GET /api/board/[problem]/images/[file]` | Returns one image. |
| `PUT /api/board/[problem]/images/[file]` | Stores one image, sent as raw bytes. Sending it again changes nothing. |

These are routes and not server actions, because actions run one at a time, stop at 1 MB and here refresh every page.

**A save**, in one transaction under the person's lock:

1. If `base` is not the current version, answer 409 with the current version.
2. If the board uses images that are not stored, answer 422 with their IDs. The browser uploads those and saves again. This also covers undoing the removal of an image.
3. Write the board, and delete stored images it no longer uses.

**Limits**

- A drawing can be up to 4 MB, not counting images. Above that the answer is 413, and the page says the board is too big to save.
- Excalidraw shrinks images to 1440 px and refuses any above 4 MB. The server checks the same size and the same list of image types.
- New images are refused with 507 once the database passes 800 MB. Neon's free plan stops all writes at 1 GB, and a full database would also stop results from being saved. The limit is one constant, to raise on a paid plan.

**In the browser**

- A change is saved 1 second after the last one, and at least every 10 seconds while drawing. Scrolling, zooming and selecting are not changes.
- Only one save runs at a time. Changes made meanwhile go into the next one.
- A failed save is tried again after 2 seconds, then at growing gaps of up to 30 seconds, and as soon as the connection returns.
- Hiding the page saves at once. Closing it with unsaved changes asks first, in browsers that allow that. iPhones do not, so closing within a second of the last stroke can lose that stroke.
- If a save arrives but its answer is lost, the next try gets a 409 that names this tab's own save. It continues from there without asking.
- Leaving the board for another page of the site keeps unsaved changes in memory and goes on trying. Opening the board again in the same tab shows them. "Back" asks first when there is a problem with saving, and drops the changes if the person agrees.
- An image that is still loading into the canvas is left out until it is ready. So is a text box with nothing in it, because Excalidraw drops those when a board is opened.
- An image on the board that does not load is asked for again when the page comes back or is online again. Until then the page says so and offers "Try again".
- If the server refuses an image, the rest of the board is still saved, and the page names the reason and that the image is not saved.
- If the login has ended, the page says so and keeps the board on screen.
- After a 404 the changes stay unsaved and are tried again later. The item may be deleted, but the person may also have logged in with another account.
- A request without an answer is given up after two minutes, so that it cannot hold up the saves after it.

**Two devices**

- Coming back to an open board checks for a newer version. With nothing unsaved it is loaded, and the undo history is cleared.
- After a 409, saving waits and the page asks: "This board was changed on another device." "Load the other one" drops the changes made here. "Keep mine" saves again on top of the version the server named.

## Rules that change

- **Imports and deleting a sheet.** An item with a board is treated like one with results: it leaves the sheet and is never deleted. In no sheet, it is listed under "Earlier", also when no sheet is left at all. It still counts as not done.
- **The check before an import.** The line about finished items becomes "3 items with results or a board are not in this list. They are kept." Only items with neither are listed as removed. The warning before deleting a sheet says the same.
- **Deleting an item by hand** is refused while it has a board: "This problem has a board. Clear the board first, then delete it."
- **The backup** gains `boards` and `boardImages`, with images as base64. It is sent in pieces, one board or image at a time, because Vercel stops a response that is not streamed at 4.5 MB. If it fails partway, the download fails instead of leaving a file that looks complete.

## Screens

- **Board**, at `/board/<item>`: outside the `(app)` group, whose menu and width would cover the canvas. It therefore calls `requireUser()` itself. A bar at the top has Back, the item's name, a link to the problem or lesson, and "Saved", "Saving" or "Not saved". Back returns to the page before, or to Today if the board was opened directly.
- **Today and Plan:** every item has a "Board" button, also when it is done. It is filled in when the board has something on it, and says so to screen readers.
- **The canvas:** light or dark follows the device. The menu keeps open, save to file, save as image, clear, background and help. Embedded websites are off. The shape library is hidden, because its contents would not be saved.
- **Fonts** come from this site. A `postinstall` script copies Excalidraw's fonts (13 MB, not committed) to `public/excalidraw/`. Without them it fetches them from `esm.sh`.

## Code

| File | Change |
|---|---|
| `src/db/schema.ts`, `drizzle/0004_boards.sql` | The two tables. |
| `src/db/boards.ts` (new) | `loadBoard`, `saveBoard`, `loadImage`, `saveImage`, `boardIds`. Each takes the user's ID. |
| `src/db/lock.ts` (new) | The lock per person, moved out of `store.ts` so that both files can use it. |
| `src/db/store.ts` | `loadAll()` returns the IDs of items with a board, never the drawings, because every page and the iPhone app call it. `planMerge` and `deleteProblem` follow the rules above, and `deleteProblem` says why it refused. |
| `src/lib/import/merge.ts` | `attempted` becomes `keep`: has results, was done before, or has a board. |
| `src/lib/board/scene.ts` (new) | What a drawing is, and which images it uses. |
| `src/lib/board/check.ts` (new) | The server's check of what the browser sends, and the size limits. |
| `src/lib/board/saver.ts` (new) | When to save, retry, upload and ask. Plain code without React or Excalidraw, so it can be tested with a fake clock and server. |
| `src/lib/board/client.ts` (new) | The browser's calls to the routes. |
| `src/lib/board/session.ts` (new) | Keeps an open board's drawing and saver outside the screen, so leaving it loses nothing. |
| `src/lib/backup.ts` (new), `src/app/api/export/route.ts` | The streamed backup. |
| `src/app/api/board/…` (new) | The four routes. |
| `src/app/board/[problem]/page.tsx`, `src/components/Board.tsx`, `BoardCanvas.tsx`, `BoardLink.tsx` (new) | The screen. Only `BoardCanvas` imports Excalidraw, and only in the browser, so no other page loads it. |
| `ItemCard`, `PlanList`, Today and Plan pages, `ImportPanel`, `SheetPicker` | The button and the new wording. |
| `scripts/copy-board-fonts.mjs` (new), `package.json`, `.gitignore` | Excalidraw and its fonts. |
| `README.md`, `CLAUDE.md` | How boards work, where their queries are, and the rule that an item with a board is never deleted. |

Images are sent with `Content-Disposition: attachment` and a content policy that blocks scripts, because an SVG opened by itself could otherwise run code as this site. They may be kept in the browser's private cache, separately for each login.

## Order of work

The first step is a throwaway test that Excalidraw builds and draws on Next.js 16.5.3. It could fail on two things: loading only in the browser, and the `*.css` rule in `next.config.ts`, which would also run Tailwind over Excalidraw's styles. If it cannot be made to work, the work stops there and the choice of canvas is opened again.

## Tests

- **Store:** a saved board is loaded again; an outdated `base` is refused, also after the board was cleared and drawn anew; a missing image is named; unused images are deleted; an empty board leaves no rows; images are refused above the size limit.
- **Keeping items:** an import and deleting a sheet both keep an untouched item with a board and remove one without; the check before an import counts them the same way; deleting by hand is refused until the board is cleared.
- **Isolation:** another person can neither read nor write a board or an image, and the database itself refuses the link.
- **Saver:** waits, groups and retries saves; never runs two at once; recognises its own save after a lost answer; uploads what is missing; stops and asks after a 409; saves the rest when an image is refused.
- **Backup:** the pieces join into valid JSON with both boards and images.
- **Phone status and rules:** adding a board changes neither the phone's answer nor XP, streak and the day's state.
- **Browser:** draw, paste an image and reload, and both are there; the button on Today is filled in; two open tabs lead to the question; a lost answer does not; unsaved changes survive leaving the board and coming back; a page without a login is sent to log in.

## Going live

Each step that touches the live site needs a yes first.

1. The sheets change goes live first, or together with this one.
2. Download a backup in Settings.
3. Deploy. The migration runs before the new code and only adds tables, so the old code keeps working meanwhile.
4. Draw on a board, paste an image, and open the same board on the phone.

Going back to the old code keeps the boards. That code does not know about them, so an import that would drop an item with a board fails without changing anything.

## Left out

- Drawing together live, and drawing without a connection.
- Several boards for one item, and searching the text on boards.
- Merging two versions of a board.
- Plan remembering which days were open when you come back from a board.
- Loading a backup into the app. That does not exist for the rest of the data either.

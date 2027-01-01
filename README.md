# DSA tracker

A web app for keeping up an hour of DSA practice a day. People log in with Google, and each has a private plan, streak and reminders. One owner decides whether new people can join. The designs are in [docs/superpowers/specs](docs/superpowers/specs).

## Run it on your computer

```bash
npm install
npm run -s secrets > .env.local
npm run dev
```

Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OWNER_EMAIL` to `.env.local` (see [Set up Google login](#set-up-google-login)), then open http://localhost:3000. Data is kept in `.data/`, with no database to install.

## Settings

| Name | What it is |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From Google, see below. |
| `OWNER_EMAIL` | The Google address of the owner. The first login with it claims the owner account for good. |
| `APP_URL` | The site's address, such as `https://example.vercel.app`, with no slash at the end. Not needed on your computer. |
| `SESSION_SECRET` | Protects the login while a person is on Google's page. From `npm run secrets`. |
| `CRON_SECRET` | Lets only Vercel trigger reminders. From `npm run secrets`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push keys. From `npm run secrets`. Changing them means turning reminders on again on each device. |
| `DATABASE_URL` | Set by the Neon integration on Vercel. |

## Set up Google login

In https://console.cloud.google.com, under Google Auth Platform:

1. Create a project and register the app with the audience **External**.
2. Under Clients, create a **Web application** client with these redirect URIs:
   - `https://YOUR-SITE/api/auth/google/callback`
   - `http://localhost:3000/api/auth/google/callback`
3. Copy the client ID and secret straight away. Google shows the secret once.
4. Under Audience, publish the app, or leave it in Testing and add each person as a test user.

New sign-ups start closed. The owner opens and closes them in Settings, and can block a person there.

## Put it on Vercel

1. `npx vercel login`, then `npx vercel link` to create the project.
2. Add Neon from the project's Storage tab and connect it to Production. Pick the **Singapore** region: Neon has none in India, the app is set to run in Singapore too, and the region cannot be changed later.
3. Add the settings above to Production with `npx vercel env add NAME production`. Use fresh secrets, not your local ones.
4. `npx vercel deploy --prod`. The build checks the settings, builds the app, then brings the database up to date.

Changing a setting takes effect on the next deploy.

## Your list

One item per row, with a header row. Only the day and the name are needed. An item can be a problem or a lesson: a link whose path starts with `/learning/` counts as a lesson.

```csv
Name,Url,Subject,Difficulty,Topics,Sprint,Day,Asha
Two Sum,https://leetcode.com/problems/two-sum,dsa,Basic,Array | Hashing,1,1,Completed
Threads and processes,https://example.com/learning/threads,operating-system,,,1,2,Yet to be taken
```

| Column | What it does |
|---|---|
| `Day` | A number, or a full date with its year. Dates only set the order. |
| `Subject` | Sets the colour and icon. DSA, OOP, operating systems, networks, low-level design, databases and system design have their own. Without this column everything is DSA. |
| `Sprint` | Groups the days. |
| `Topics` | Several topics can be split with `\|`. |
| `Hint` | Shown after 30 minutes on a problem. |
| A progress column | Any column of values such as "Completed". The app asks which one is yours. Finished items are ticked off without XP. |

### Sheets

You can keep several lists, called sheets. One is active, and Today, the reminders and the iPhone app follow it. Every import asks where the list goes:

- **New sheet** adds the list beside the others. It becomes the active one unless you untick that.
- **Update** replaces what is in a sheet you already have.

An item in two sheets is the same item, matched by its link or name, so finishing it counts in both. Results always stay. Finished items that no sheet holds any more are listed under "Earlier".

Plan is where you open, rename and delete sheets, and where you choose the active one.

### Boards

Every problem and lesson has a board: an endless whiteboard for notes, drawings and pasted images. Open it with the Board button on Today or Plan. An item has one board however many sheets hold it.

- A board saves itself a moment after each change. If the same board was changed on another device, the app asks which one to keep.
- An item with a board is never deleted. If no sheet holds it any more, it is listed under "Earlier".
- Boards and their images are part of the backup in Settings.
- Images are kept in the database, each up to 4 MB. Once the database holds 800 MB, new images are refused and drawings still save. The limit is `DATABASE_LIMIT` in `src/db/boards.ts`.

## iPhone app

People log in to the iPhone app with the same Google account. It needs no settings of its own.

1. The app opens `/api/auth/google?app=<challenge>`, where the challenge is the base64url SHA-256 of a random verifier it keeps.
2. After Google, the site returns to `dsareminder://login?code=…`, or `?problem=…` if the login failed.
3. The app sends the code and verifier to `POST /api/auth/app` within a minute and gets a token. `DELETE` logs it out.
4. `GET /api/status` with `Authorization: Bearer <token>` says whether today's whole set is done and what is left.

## Checks

```bash
npm test            # rules, import and database
npm run typecheck
npm run lint
npm run test:e2e    # builds the app and uses it in a browser (needs Postgres installed)
```

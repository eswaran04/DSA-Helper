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

## Your problem list

One problem per row, with a header row. Only `Day` and `Problem` are needed.

```csv
Day,Problem,Link,Topic,Difficulty,Hint
1,Two Sum,https://leetcode.com/problems/two-sum,Arrays,Easy,
1,Valid Anagram,https://leetcode.com/problems/valid-anagram,Strings,Easy,Count the letters
```

`Day` can be a number or a full date with its year. Dates only set the order.

## Checks

```bash
npm test            # rules, import and database
npm run typecheck
npm run lint
npm run test:e2e    # builds the app and uses it in a browser (needs Postgres installed)
```

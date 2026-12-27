# DSA tracker

A private web app for one person to keep up an hour of DSA practice a day. The design is in [docs/superpowers/specs](docs/superpowers/specs/2026-12-27-dsa-tracker-design.md).

## Run it on your computer

```bash
npm install
{ echo "APP_PASSPHRASE=local-dev-pass"; npm run -s secrets; } > .env.local
npm run dev
```

Open http://localhost:3000 and log in with `local-dev-pass`. Data is kept in `.data/`, with no database to install.

## Settings

| Name | What it is |
|---|---|
| `APP_PASSPHRASE` | Your login, at least 8 characters. Changing it logs out every device. |
| `SESSION_SECRET` | Signs the login cookie. From `npm run secrets`. |
| `CRON_SECRET` | Lets only Vercel trigger reminders. From `npm run secrets`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push keys. From `npm run secrets`. Changing them means turning reminders on again on each device. |
| `DATABASE_URL` | Set by the Neon integration on Vercel. |

## Put it on Vercel

1. `npx vercel login`, then `npx vercel link` to create the project.
2. Add Neon from the project's Storage tab and connect it to Production. Pick the **Singapore** region: Neon has none in India, the app is set to run in Singapore too, and the region cannot be changed later.
3. Add the five settings above to Production with `npx vercel env add NAME production`. Use a long passphrase and fresh secrets, not your local ones.
4. `npx vercel deploy --prod`. The build brings the database up to date first.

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
npm run test:e2e    # builds the app and uses it in a browser
```

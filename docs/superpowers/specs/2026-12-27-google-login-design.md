# Google login and separate accounts: design and build plan

## Goal

People log in with Google instead of a shared passphrase. Each person has a private plan, streak, XP and reminders. The owner can stop new people from joining. Nothing already saved is lost.

## Who can get in

| Person | Sign-ups open | Sign-ups closed |
|---|---|---|
| Owner | Gets in | Gets in |
| Has an account | Gets in | Gets in |
| New person | Account is created | Sees "New sign-ups are closed" |
| Blocked by the owner | Refused | Refused |

- **Owner:** the verified Google email that matches the `OWNER_EMAIL` setting on Vercel. "First person to log in" is not used, because a stranger could get there first.
- **After the first login** the account is tied to Google's permanent account ID (`sub`), not the email, as Google advises. `OWNER_EMAIL` is only used to claim the owner account once.
- **Sign-ups start closed.** The owner opens them in Settings.
- While sign-ups are open, anyone with a Google account and the link can join.
- An email Google has not verified is always refused.

## Login flow

`openid-client` runs Google's standard server flow with PKCE, state and nonce, and checks the ID token. Scopes are `openid email profile` only.

1. `/api/auth/google` saves state, nonce and the PKCE verifier in a signed, httpOnly, 10-minute cookie, then sends the person to Google.
2. `/api/auth/google/callback` checks them, exchanges the code, applies the table above, and starts a session.
3. Errors return to `/login` with a plain message. Google's tokens are not stored.

The callback address comes from `APP_URL`, never from the request. Someone who opens another address of the same deployment is sent to `APP_URL` first, because the cookies only work there. Both cookies are `SameSite=Lax`.

A session is a random token in an httpOnly cookie. The database stores only its hash, so logging out or blocking someone takes effect at once. Sessions last 180 days.

**Why not a full login framework:** Better Auth would work, but it adds four tables, and its docs do not say what a refused person sees. With one provider, a certified library and two routes are less to maintain. `next-auth` v5 is still in beta, and `arctic` is no longer supported.

## Data

New tables:
- `users`: Google ID, email, name, owner flag, blocked time, joined time.
- `logins`: token hash, user, expiry.
- `app_settings`: one row with `signups_open`.

Every existing table gets a `user_id`: `settings`, `problems`, `attempts`, `sessions`, `daily_choices`, `push_subscriptions`, `push_log`. Unique rules become per person, such as one running timer each. The one exception is a push endpoint, which stays unique across everyone: it is one browser, so turning reminders on moves it to whoever is logged in. `login_attempts` is dropped with the passphrase.

**Keeping current data:** the migration creates the owner's account with no Google ID yet and gives it every existing row. The first login that matches `OWNER_EMAIL` claims it. The migration runs in one transaction, so a failure changes nothing. Its SQL is written by hand: add `user_id` as optional, fill it in, then make it required and swap the keys. Generated SQL would fail on a database that already has rows.

**Keeping people apart:** store functions take the user's ID and filter every read and write by it. The ID comes only from the session, never from the browser. A composite foreign key makes the database itself refuse a result that points at someone else's problem. The timer's current problem gets the same protection, and deleting a problem clears only that field. Locks are per person, so one person's import does not hold up another.

**Races:** the owner account is claimed with a single update that only works while its Google ID is empty. Whether sign-ups are open is checked again inside the transaction that creates an account.

## Reminders

Each scheduled run goes through every active person who has reminders on, decides for each one separately, and records the send per person. One failure does not stop the rest. Logging out removes that device's reminders, so a shared phone does not get the last person's messages. Settings shows reminders as on only when the server also has this device under this person.

## Screens

- **Login:** one "Continue with Google" button.
- **Settings, everyone:** name, email and log out. "Download a backup" exports only your own data.
- **Settings, owner only:** a switch for new sign-ups, and a list of people with name, email and joined date, each with Block or Unblock. Blocking keeps their data. The owner cannot be blocked. The app never shows the owner anyone else's plan or results.

A new person starts with an empty plan, and a start date of 1 January 2027 or the day they join, whichever is later. The study day stays on India time for everyone.

**Left out:** invitations by email, deleting accounts, leaderboards, other login providers, time zones per person.

## Settings on Vercel

| Name | Set by |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | You, from Google |
| `OWNER_EMAIL` | You |
| `APP_URL` | Me: `https://dsa-prep-helper.vercel.app` |
| `APP_PASSPHRASE` | Removed once Google login works |

The build check covers the new names, so a missing or badly formed one stops the build instead of the site. It checks the form as well: the client ID ends in `.apps.googleusercontent.com`, the owner email looks like an email, and `APP_URL` is https with no slash at the end. Emails are compared trimmed and in lower case.

## Setting up Google

Use a personal Google account at https://console.cloud.google.com, under Google Auth Platform.

1. Create a project and register the app. For the audience, choose **External**.
2. Under Clients, create a **Web application** client with exactly these redirect URIs:
   - `https://dsa-prep-helper.vercel.app/api/auth/google/callback`
   - `http://localhost:3000/api/auth/google/callback`
3. Copy the secret straight away. Google shows it only once.
4. Under Audience, publish the app so its status is **In production**. These three basic scopes need no Google review.

The second address lets the local app use the same Google login once the passphrase is gone.

## Build steps

Logic is written test-first.

1. Commit the current code locally as a baseline, then finish the live checks that were interrupted: login page, database and schedules. Old faults must not be mistaken for new ones.
2. Schema and handwritten migration, tested by upgrading a database that already holds old data.
3. Per-person store functions. Every one gets a test that a second person cannot read or change the first person's rows. The risky ones are `undoAttempt`, `applyImport`, `saveProblem`, `deleteProblem`, `swapDays` and `exportAll`.
4. Access rules, sessions and the two login routes.
5. Login and Settings screens, and reminders per person.
6. Browser tests against a stand-in Google server that runs only in tests and is refused on Vercel.
7. Change the Vercel build order to settings check, `next build`, then migration, so a failed build never leaves the old site on a new database.
8. Go live, after a separate yes from the owner (see below).

## Going live

1. Take a copy of the live database as a Neon branch.
2. Deploy. Between the migration and the switch to the new version, the old site shows errors for a short time.
3. Log in as owner, check the plan and results are there, then remove `APP_PASSPHRASE`.
4. Test Google login and a reminder inside the app installed on a phone.

Going back to the old version with Vercel's rollback will not work after the migration. The way back is the Neon branch plus the old version.

## Checks

- Every row of the access table above, plus an unverified email and an owner whose email later changes.
- Wrong or missing state, wrong nonce, a reused callback, and a cancelled Google screen.
- Closing sign-ups while someone is on Google's screen: they are refused when they return.
- Two people with the same problem title and link keep separate results, timers, exports and reminders.
- A member calling the owner-only actions directly is refused.
- A browser that changes hands sends reminders only to the person now logged in.
- A blocked person is out on their next request and gets no more reminders.

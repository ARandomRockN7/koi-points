# KoiPoints

A family habit and rewards app. Until the January 1, 2027 launch the app shows version 1.0.0 and has no update log.

On a laptop it can run with an embedded Postgres database. A Vercel deployment uses a hosted Supabase project for Postgres and sign-in. It does not use the local database.

## Run on localhost

You need Node.js 22.13+ or 24.

```bash
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4310. On the first start, the server writes a one-time setup code to `local-data/setup-code.txt`. Enter it with your name, email and a password to create the first family reviewer. Sign-in then opens the family workspace. If it is not set up yet, a reviewer can load the starting data.

Local data is stored in `local-data/pg`. Set `KHOI_DATA_DIR` to keep it somewhere else.

For development with live reload, run `npm run dev` and open the address Vite prints.

## Supply the handoff data

The starting family habits and rewards come from the extracted handoff folder. They are not included in this source.

By default the app looks in its parent folder, so placing this project at `Khoi/app` beside `Khoi/data` works as is. If the handoff lives elsewhere, point `KHOI_HANDOFF_DIR` at the folder that contains `data/`, or at the `data` folder itself:

```bash
KHOI_HANDOFF_DIR=/path/to/Khoi npm start
```

The app reads `personal.json` and `starter-schedule.csv` into private storage. Family history already stored from earlier imports stays in place and still counts toward points, check-ins and the log.

## Accounts and roles

Accounts are invite-only. A family reviewer opens **Family → People → Invite someone** and shares the one-time link, which expires after 7 days.

| Role            | Can do                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Family reviewer | Approve rewards and bonus tasks, edit habits and rewards, change settings, manage accounts and data |
| Khoi            | Check in habits, update bonus task progress, request rewards and choose a goal                      |
| Viewer          | See progress, the daily log and rewards, without changing anything                                  |

The server checks every action, and Postgres row-level security enforces the same roles.

## Everyday use

- On **Today**, tap the round check to mark a habit done. Tap the habit’s name to clear a mark, add a note or see its progress.
- **Progress** has week, month and year views.
- **Log** lists each day’s activity, the points it changed and the running balance, with search and filters.
- The **+ Add** button opens quick actions. Reviewers can add a habit, bonus task or reward. Khoi can request a reward, update a bonus task or choose a goal.
- The moon button switches between light and dark mode. The account button beside it has **Appearance**, where **System** follows the device.
- Until launch, the version number in the lower-left corner shows 1.0.0 and does not open an update log. After launch, it opens a simple list of releases.
- Download a backup from **Family → Settings → Data and backups**. Restore it in the same place; a preview appears before anything changes.
- CSV exports put an apostrophe before text that a spreadsheet could run as a formula, such as a note starting with `=`. Text that already starts with apostrophes before such a character gets one more, so removing a single leading apostrophe from those cells restores the original text. Numbers are exported unchanged.

## Connect hosted Supabase

A hosted deployment needs a Supabase project. Do not point Vercel at the local `local-data` database.

1. Create a Supabase project, or use the project already chosen for this app. Applying migrations changes that project, so do that only when you are ready.
2. In **Authentication → Sign In / Providers**, keep email sign-in on and turn off **Allow new users to sign up**. The app creates accounts for invited people.
3. Apply the migrations in order. Either paste each file into the SQL editor and run it, or use the Supabase CLI from this folder:
   - `supabase/migrations/20261228000000_khoi_schema.sql`
   - `supabase/migrations/20261228000100_khoi_gateway.sql`
   - `supabase/migrations/20261228000200_khoi_hardening.sql`
   - `supabase/migrations/20261228000300_khoi_integrations.sql`
   - `supabase/migrations/20261230000000_khoi_avatar.sql`
   - `supabase/migrations/20261230120000_khoi_reward_requests.sql`
   - `supabase/migrations/20261231020000_khoi_projects.sql`
   - `supabase/migrations/20261231030000_khoi_week_start.sql`
   - `supabase/migrations/20261231040000_khoi_habit_sharing.sql`
   - `supabase/migrations/20261231120000_khoi_decline_reason.sql`
   - `supabase/migrations/20261231180000_khoi_schedule_look.sql`
   - `supabase/migrations/20270101120000_khoi_free_purchase.sql`

   ```bash
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote
   ```

   This CLI applies migrations to the local database unless `--remote` is passed.

4. For a local server that talks to hosted Supabase, copy `.env.example` to `.env.local` and fill it in from **Project Settings → API Keys**:
   - `SUPABASE_URL`: the project URL
   - `SUPABASE_ANON_KEY`: the anon or publishable key. `SUPABASE_PUBLISHABLE_KEY` is accepted as the same value.
   - `SUPABASE_SERVICE_ROLE_KEY`: the service role or secret key. `SUPABASE_SECRET_KEY` is accepted as the same value.
   - `KHOI_SERVER_KEY`: a new random value of at least 32 characters, for example from `openssl rand -hex 32`
   - `KHOI_SETUP_CODE`: a one-time code you choose, used only to create the first family reviewer
5. Register the server key. Run `npm run --silent server-key` and execute the SQL it prints in the SQL editor. Only a hash of the key is stored.
6. Upload the starting data with `npm run seed`. Keep the handoff files off GitHub. Point `KHOI_HANDOFF_DIR` at the folder that holds them.
7. Run `npm run build && npm start`. The server reports `supabase storage`. Create the first reviewer with `KHOI_SETUP_CODE`.

Keep `.env.local` private. To go back to local storage, rename `.env.local`.

## Deploy to Vercel

The Vercel function uses hosted Supabase. If `SUPABASE_URL` and the other required variables are missing, `/api` returns that the server is not configured.

Set these environment variables on the Vercel project for Production, and for Preview if you use preview deployments:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `KHOI_SERVER_KEY`
- `KHOI_SETUP_CODE`

`SUPABASE_PUBLISHABLE_KEY` can stand in for `SUPABASE_ANON_KEY`, and `SUPABASE_SECRET_KEY` can stand in for `SUPABASE_SERVICE_ROLE_KEY`. Set one name from each pair, not both.

TickTick stays off unless these are also set:

- `TICKTICK_CLIENT_ID`
- `TICKTICK_CLIENT_SECRET`
- `TICKTICK_ENCRYPTION_KEY`
- `TICKTICK_REDIRECT_URI` (optional)

```bash
npx vercel login
npx vercel link
npx vercel env add SUPABASE_URL production
# Repeat for SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, KHOI_SERVER_KEY and KHOI_SETUP_CODE.
npx vercel --prod
```

`vercel.json` builds the site and sends `/api` requests to the function in `api/index.js`. `.vercelignore` keeps local data, databases and secrets out of the upload. Do not upload `.env.local`, `local-data` or login files.

### Use a Cloudflare domain

1. In the Vercel project, open **Settings → Domains** and add the domain.
2. In Cloudflare **DNS → Records**, add the record Vercel shows. This is usually a `CNAME` to `cname.vercel-dns.com` for a subdomain, or an `A` record to `76.76.21.21` for the root domain.
3. Set the record to **DNS only** (grey cloud).
4. Wait for Vercel to confirm the domain and issue its certificate.

## Connect TickTick (optional)

TickTick sync is off until its credentials are set. It reads finished tasks from TickTick and never changes anything there. It works only in the Family workspace.

1. Use a fixed address for the app. On Vercel, deploy to the final domain first. Locally, use `http://127.0.0.1:4310`.
2. Sign in to the [TickTick Developer Center](https://developer.ticktick.com/manage) and create an app.
3. Set the app’s OAuth redirect URL to your address followed by `/api/tt/cb`, for example `https://points.example.com/api/tt/cb` or `http://127.0.0.1:4310/api/tt/cb`. TickTick allows at most 64 characters.
4. Add these values to `.env.local`, or to the Vercel project’s environment variables:
   - `TICKTICK_CLIENT_ID`: the client ID from the Developer Center
   - `TICKTICK_CLIENT_SECRET`: the client secret
   - `TICKTICK_ENCRYPTION_KEY`: a new random value, for example from `openssl rand -hex 32`
   - `TICKTICK_REDIRECT_URI` (optional): the exact redirect URL, if it differs from the address people use
5. Restart the server or redeploy. If you use Supabase, make sure the integrations migration has been applied.
6. Khoi signs in to the Family workspace, opens **Family** and selects **Connect TickTick**, then approves access with his TickTick account. A reviewer can also connect from **Family → Settings**.
7. A reviewer opens **Family → Settings → TickTick**, selects **Set up syncing**, and chooses the school lists, the daily habit and a start date.
8. Finish one task in TickTick and select **Sync now** to check the result.

When at least one task in those lists is finished on a day, the chosen habit is marked done for that day. Days without a finished task stay unmarked, and existing marks are kept. A reviewer can also link one open task to a new bonus task, which waits for approval once it is finished. Syncing runs when Khoi or a reviewer opens the app, at most every five minutes, or on demand. A newly added list, a different habit, or syncing that is turned back on counts only from the day of that change. Reviewers see TickTick problems in **Family → Queue**.

The access token is encrypted and stored only on the server. Backups include the sync settings and links but never the token. TickTick access eventually expires, and the TickTick panel then offers **Reconnect TickTick**. Changing `TICKTICK_ENCRYPTION_KEY` also requires reconnecting.

## Tests and checks

Tests use the handoff data, so set `KHOI_HANDOFF_DIR` if it is not in the parent folder.

```bash
npm run format:check
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

`npm test` covers scoring, roles, row-level security on local Postgres and TickTick sync against a mock API. `npm run test:e2e` builds the app and runs browser tests against a temporary database.

## How it fits together

- `src/domain`: scoring, dates and review logic shared by the browser and server.
- `src/server`: the API, commands, imports and storage.
- `src/server/integrations`: connections to outside services. Each feature is a `SyncModule` in `module.ts`, and `ticktick/` holds the TickTick API client. Two-way habit sync or proof of completion can be added as new modules. A new kind of link that Khoi’s account writes also needs a migration granting that access.
- `src/client`: the React interface. After launch, add one `changelog.ts` entry per day of changes. A minor update that covers that day's changes uses the next patch version, such as 1.0.1, with the real date.
- `supabase/migrations`: tables, row-level security and the server gateway functions.

Each request loads a workspace from Postgres, applies changes in an in-memory working copy and commits them in one transaction. If two changes overlap, the later one is reapplied to the newer data. Points are always calculated from the stored records. After editing `src/server/working-schema.sql`, run `npm run schema`.

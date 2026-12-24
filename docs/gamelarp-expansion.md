# GameLarp expansion: progress and reference

Working notes for the 15-part expansion. The table says what is done and how it was checked; resume
at the first row that isn't "verified". Everything under it is reference for running the site.

"Verified" means: tests on H2 and on a real MySQL 8.4, and a browser journey against the running site.
Steam, Discord, Epic, IGDB and IsThereAnyDeal were only ever tested against made-up servers
(`FakeProviders`), because there are no keys here. Nothing was tried against the real ones.

## Progress

| #   | Group                   | State                               | Main files                                                         | Tests run                                                                                                                                                                                                                                                       | Open                                               |
| --- | ----------------------- | ----------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 01  | Audit and baseline      | verified                            | `scripts/catalog-manifest.mjs`                                     | the checks that existed before, catalog manifest                                                                                                                                                                                                                | -                                                  |
| 02  | Migrations and switches | verified                            | `db/migration`, `setup/`, `feature/`                               | `MigrationUpgradeTest`, `FeatureSwitchTest`, `ApiSwitchedOffTest`; an old database upgraded and started twice with every old row unchanged; the old server run on the upgraded database                                                                         | TiDB only runs in GitHub Actions                   |
| 03  | Personal library        | verified                            | `library/`, `components/library/`                                  | `LibraryPlusTest`, journeys `tracking`, `library`                                                                                                                                                                                                               | -                                                  |
| 04  | Discovery and game info | verified                            | `lib/filters.ts`, `lib/hardware.ts`, `routes/compare.tsx`          | `discovery.test.ts`, journey `discovery`                                                                                                                                                                                                                        | captions only where Steam has them                 |
| 05  | Overview and recap      | verified                            | `history/`, `lib/overview.ts`, `routes/shared.$token.tsx`          | `DiscoveryAndHistoryTest`, journey `discovery`                                                                                                                                                                                                                  | -                                                  |
| 06  | What to play next       | verified                            | `picks/`, `lib/picks.ts`, `routes/next.tsx`                        | `overview-and-picks.test.ts`, journey `discovery`                                                                                                                                                                                                               | -                                                  |
| 07  | Accounts and settings   | verified, emails only into a folder | `account/`, `notice/`, `components/account/`                       | `AccountTest`, journey `account`                                                                                                                                                                                                                                | no real mail server tried                          |
| 08  | Community               | verified                            | `community/`, `routes/community.*.tsx`, `routes/players.$username` | `CommunityTest`, journey `community`                                                                                                                                                                                                                            | -                                                  |
| 09  | Achievements            | verified                            | `achievement/`                                                     | `AchievementTest`, journey `community`                                                                                                                                                                                                                          | -                                                  |
| 10  | Administration          | verified                            | `admin/`, `media/`, `components/admin/`, `data/overlay.ts`         | `AdminTest`, journey `admin`                                                                                                                                                                                                                                    | -                                                  |
| 11  | Connections             | written, live providers unverified  | `connect/`, `components/account/ConnectionsTab.tsx`                | `ConnectionTest`, journey `connections`                                                                                                                                                                                                                         | needs keys; Epic needs Epic's approval             |
| 12  | Prices                  | written, live source unverified     | `price/`, `components/game/GamePrices.tsx`                         | `PriceTest`, `prices.test.ts`, journey `prices`                                                                                                                                                                                                                 | IsThereAnyDeal gives out no new keys at the moment |
| 13  | Design and navigation   | verified                            | `styles/`, `components/Tabs.tsx`, `lib/early.ts`                   | 43 pages at 360, 768 and 1024 pixels: nothing cut off, no sideways scrolling, no errors; pictures of the new pages looked at on a desktop and a phone; layout shift compared with the version before                                                            | no screen reader and no real phone tried           |
| 14  | Regression gates        | verified                            | `e2e/`                                                             | all journeys on an empty database; `guest` and `tracking` with every switch off; `preview` against the static build; the packaged server with `.github/smoke-test.mjs`; `start.cmd` on an empty computer folder and on an old database, with backup and restore | -                                                  |
| 15  | Handoff                 | done                                | this file, `README.md`                                             |                                                                                                                                                                                                                                                                 | -                                                  |

### Results on December 23, 2026

| Check                                       | Before the expansion         | Now                                              |
| ------------------------------------------- | ---------------------------- | ------------------------------------------------ |
| Games, screenshots, missing files           | 300, 1,568, 0                | the same, no address, picture or list changed    |
| Server tests                                | 32 on H2                     | 143 on H2 and the same 143 on MySQL 8.4          |
| Site tests                                  | 29                           | 70                                               |
| Browser steps                               | none                         | 75 on the full site, 8 on the preview            |
| JavaScript for the first page, compressed   | 265 to 312 KB                | 310 to 384 KB                                    |
| Pictures on the first visit to home         | 309                          | 312                                              |
| Layout shift of a game page, phone, desktop | 0.002 to 0.012, 0.016 to 0.1 | 0.01, 0.08 to 0.1 (the title growing, as before) |

## Switches

Each part is a switch in `application.properties` (`gamelarp.features.*`), off unless `FEATURES=true` or
`FEATURE_<NAME>=true` is set. `start.cmd` turns all of them on through `..\tools\gamelarp-local.properties`.
A switch that is off removes the controls from the site and makes its addresses answer 404. What it
stored stays.

| Switch         | What it turns on                                                                         |
| -------------- | ---------------------------------------------------------------------------------------- |
| `library`      | favourites, wishlist, owned, tags, collections, replays, bulk actions, files             |
| `discovery`    | more filters, comparison, facts from Steam, trailers, "can my PC run it"                 |
| `history`      | dated sessions, overview, recap                                                          |
| `picks`        | What to play next, hiding games, better "Same energy"                                    |
| `account`      | settings, email links, password reset, two-factor login, notifications, data export      |
| `community`    | profiles, friends, feed, discussions, reactions, partner finder, reports                 |
| `achievements` | points, levels, badges, challenges, leaderboard, achievements per game                   |
| `admin`        | the staff pages. Switched off, published edits of the catalog stay visible               |
| `connections`  | Steam, Discord, Epic and IGDB, each only with its keys; logging in with Steam or Discord |
| `prices`       | prices, their history and alerts, only with a key                                        |

The preview on GitHub Pages has no server. `discovery` and `picks` work there, the rest is left out and
the review form, contact form and login say so before anybody types.

## Database changes

Flyway runs the files in `backend/src/main/resources/db/migration` in this order, each once, and notes
them in `flyway_schema_history`. `V1` is the old `schema.sql` word for word: on an existing database it
finds its tables and changes nothing. Everything after it only adds tables, columns and indexes.

| File           | Adds                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `V1__baseline` | `reviews`, `contact_messages`, `users`, `library_entries`, as before                                                                                                                                               |
| `V2.1`–`V2.3`  | columns for minutes, source and removal; `playthroughs`, `play_sessions`, `library_events`, `game_marks`, `tags`, `collections`, `hardware_profiles`, `pick_feedback`; old hours become an undated opening balance |
| `V3.1`, `V3.2` | roles, confirmed email, two-factor and suspension on `users`; settings, tokens, recovery codes, notifications                                                                                                      |
| `V4.1`–`V4.3`  | an optional account on `reviews`; people, threads, replies, reactions, reports, finder                                                                                                                             |
| `V5`           | points, badges, challenges, achievements per game                                                                                                                                                                  |
| `V6.1`, `V6.2` | a state on `contact_messages`; edited games, old addresses, home page, announcements, log, uploads                                                                                                                 |
| `V7`           | connections, sync jobs, titles to match                                                                                                                                                                            |
| `V8`           | offers, price history, alerts                                                                                                                                                                                      |
| `V9`           | logins, in Spring Session's two tables                                                                                                                                                                             |
| `V10`          | email and password may be empty, for players who only use Steam or Discord                                                                                                                                         |
| `V11`          | the uploaded pictures themselves, which were files before                                                                                                                                                          |

**PostgreSQL (Supabase)** has its own folder, `db/postgresql`, because the two write tables differently. Its `V8`
is everything from `V1` to `V8`. A later change needs a file in both folders, with the same number, and
SQL in the Java code has to work on both. `setup/DatabaseCopy` moves the rows from MySQL to PostgreSQL, see
[README](../README.md#supabase).

Hours: `library_entries.hours_played` stays correct for an older server. The exact total is
`undated_minutes` plus the dated sessions, or what Steam says if the player picked that.

### Backup

`powershell -ExecutionPolicy Bypass -File scripts\backup.ps1` writes the database, with the uploads in it, to
`..\tools\backups`. `start.cmd` does the database part by itself before the first upgrade. Keep
`..\tools\gamelarp-local.properties` too: it holds the key for two-factor logins.

### Restore

Stop the server, then, from the project folder (this replaces everything that is in the database now):

```powershell
$mysql = "..\tools\mysql-8.4.13-winx64\bin\mysql.exe"
& $mysql --defaults-extra-file=..\tools\mysql-root.cnf -e "DROP DATABASE gamelarp; CREATE DATABASE gamelarp CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
cmd /c "..\tools\mysql-8.4.13-winx64\bin\mysql.exe --defaults-extra-file=..\tools\mysql-root.cnf gamelarp < ..\tools\backups\gamelarp-DATE.sql"
```

### Going back without losing anything

1. First choice: keep the new version and set `FEATURES=false` (or one `FEATURE_...=false`). The site is
   then the old one, and nothing that was saved is lost.
2. To run the old version again: the old server works on the upgraded database, because no old column
   was changed or removed. It ignores the new tables. Two things to know: games removed less than 30
   days ago show up again (the new version keeps them for Undo), and a removed game can't be added again
   with the old version until then. If somebody changes hours with the old version, the new one takes that
   total over when it runs again.
3. Restoring the backup is the last resort: everything saved after it is lost.

There is no script that takes the new tables away, on purpose.

## The first administrator

Nobody is an administrator by default and no form can make one. Register normally, then start the server
once with that username:

```powershell
.\start.cmd -Admin yourname
```

This only works while there is no administrator. More are made on the site under Admin, Players. The last
one can't be demoted, suspended or deleted. Without `start.cmd` it is the environment variable
`FIRST_ADMIN`.

| May do                                                          | Guest | Player | Moderator | Administrator |
| --------------------------------------------------------------- | :---: | :----: | :-------: | :-----------: |
| Browse, compare, review as a guest, write to the site           |  yes  |  yes   |    yes    |      yes      |
| Own library, profile, friends, posts, alerts, connections       |       |  yes   |    yes    |      yes      |
| See reports, hide and restore reviews, posts and listings       |       |        |    yes    |      yes      |
| Edit games, uploads, home page, announcements                   |       |        |           |      yes      |
| Read contact messages, numbers, the log                         |       |        |           |      yes      |
| Suspend players, change roles                                   |       |        |           |      yes      |
| Decide about unclear Steam titles, use IGDB, export the catalog |       |        |           |      yes      |

The server checks this for every address (`/api/staff/**` and `/api/admin/**`), not only the menu. The log
keeps who did what to what, never what a post or message said.

## Editing the catalog

`src/data/catalog.json` stays the base that both the site and the server read. What administrators publish
is kept in the database and laid over it, in the server (`GameCatalog`) and in the browser
(`GET /api/catalog`, `src/data/overlay.ts`). A new version of `catalog.json` never undoes an edit or brings
an archived game back. Drafts are visible to administrators only.

- Archiving takes a game out of lists and search. Its page, reviews and everybody's progress stay.
- Deleting only works for games nobody uses. The page lists what is in the way.
- A changed address keeps its old one: `/games/old` leads to `/games/new`.
- For the preview site: Admin, Games, Export gives a ZIP with published games only. Unpack it over the
  project, run `node scripts/make-art.mjs` and build. Nothing is published by that.

Uploads are JPEG or PNG up to 8 MB and 40 megapixels. The server decodes and writes them again, which also
removes hidden data such as a location, and gives them random names. They are in the table `media`, so every
copy of the server and every backup has them. What nobody uses for a week is deleted. Pictures from before
`V11`, which were files in `DATA_DIR/media`, move there when the server starts. The files stay.

## How things are counted

- **Backlog:** owned and Plan to play. **Replaying:** Playing, with a second or later playthrough open.
- **Completed** is the main game. **100%** is a completion marked as "everything there is to do".
- **Completion percentage:** games finished at least once, of games ever started. The wishlist and Plan to
  play don't count, and finishing a game twice counts once.
- **Hours:** what was entered without a date plus dated sessions. Days, streaks and years only use dated
  sessions, in the player's time zone. A note never counts as playing.
- **Points:** finishing a game 100 (three a day), doing everything 50, a replay 25, a review of a game you
  played 20 (two a day), a badge 50, a monthly challenge 75. Each has its own key in the database, so the same
  thing never counts twice. Take a completion back and its points go. Hours never earn points, because
  nobody can check them.
- **Levels:** level n starts at 50 × n × (n − 1) points: 100, 300, 600 and so on.
- **Leaderboard:** only players who switched it on, last 30 days or this year. Equal points share a place.
- **How many players have a badge** is a share of the players of this site, shown with that number.
- **Numbers for administrators** start when they were first measured; earlier days are marked as not measured.

## What happens to a deleted account

It takes the password (and the code, with two-factor login) and typing the username. Then at once:

- Every login ends, connected accounts are disconnected, waiting jobs and alerts stop.
- Deleted: library, notes, sessions, tags, collections, share links, friends, notifications, settings, PC,
  points, listings, uploads.
- Reviews, discussions and replies written with the account: the player chooses. Either they are deleted, or
  they stay under the name "Deleted player".
- Reviews written as a guest never belonged to the account and stay. So do contact messages.
- Old backups still have the data until they are deleted by hand.

## Library files

Export and import are under My Library, Import and export, with an example file. CSV has one line per game:
`slug,title,status,hours,completion,completed_on,favourite,wishlist,owned,tags,notes`. JSON also has
playthroughs, sessions and collections, and starts with `{"format": "gamelarp-library", "version": 1}`.
At most 2,000 games per file. Empty fields mean "not said" and never clear anything.

Games are found by `slug` first, then by title. A title that fits several games is a question, not a guess.
Existing games are skipped, filled in where they are empty (the default) or overwritten. Hours are totals, so the same file
twice changes nothing. Cells that a spreadsheet would run as a formula get a leading apostrophe.

## Other services

All of them are off until their keys are in `..\tools\gamelarp-local.properties` (or the environment). Keys stay
on the server; the site only learns whether there is one. If a service is down, old data stays and the rest
of the site doesn't notice. Return addresses to register are `<SITE_URL>/api/connections/<name>/return`.

### Logging in with Steam or Discord

On the login page as soon as `connections` is on; Discord once it has its keys, Steam even without one.

- A connected account logs its player in. Anybody else picks a username and gets an account without email and
  password. An email that looks the same never connects anything by itself, because nobody proved it.
- Two-factor login still asks for its code, and a suspended account stays out.
- Connecting asks for the password, since the connected account can log in from then on. The player gets a notice.
- Without a password, changes that ask for one need a login with Steam or Discord in the last 15 minutes instead.
  The last way in can't be disconnected before there is an email and a password (Account, "Add them").
- Logging in with Steam also starts an update of the games, for players who have it done daily.

### Steam

`STEAM_API_KEY`, from <https://steamcommunity.com/dev/apikey>. Only for reading games; logging in works without it.

- **Does:** login on Steam's own page (OpenID, no password reaches GameLarp), owned games, hours, achievements.
  Nothing is imported before the player has seen the list and agreed. Updates by button, or daily if wanted.
- **Can't:** see anything the player's Steam profile hides. Steam then answers with nothing, which the site says,
  instead of calling the library empty. Prices, wishlists and live activity aren't read.
- **Rules:** 100,000 calls a day, only data the player asked for, the site needs a privacy notice and must not
  look like Steam's own. <https://steamcommunity.com/dev/apiterms>,
  <https://partner.steamgames.com/doc/webapi/IPlayerService>,
  <https://partner.steamgames.com/doc/webapi/ISteamUserStats>, <https://partner.steamgames.com/doc/features/auth>
- **Unverified:** the exact answers for hidden profiles are from experience, not from those pages.

### Discord

`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, from <https://discord.com/developers/applications>.
<https://docs.discord.com/developers/topics/oauth2>

- **Does:** logs players in, and shows the Discord name on the profile if the player switches that on. Asks for `identify` only, uses
  the token once and revokes it.
- **Can't:** set what Discord shows as "playing". Websites don't get that; it needs an app on the player's computer.

### Epic Games

`EPIC_CLIENT_ID`, `EPIC_CLIENT_SECRET`, from <https://dev.epicgames.com/portal>, and Epic has to approve the
application first. <https://dev.epicgames.com/docs/web-api-ref/authentication>

- **Does:** says which Epic account is the player's. Nothing else.
- **Can't:** read owned games, hours or achievements: Epic has no such access for other sites. Those come in as a file.
- **Unverified:** Epic's documentation page didn't load here, so the addresses come from other projects
  (<https://www.ory.com/docs/integrates-with/social-sign-in/epic-games>,
  <https://arcticjs.dev/providers/epicgames>). Check them before switching it on.

### IGDB

`IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET`: a Twitch application, <https://api-docs.igdb.com/#getting-started>.

- **Does:** fills empty fields in the game editor. An administrator ticks what to take; nothing is overwritten
  by itself, and the game's page names IGDB as a source.
- **Rules:** four requests a second. Free for non-commercial use; otherwise ask partner@igdb.com.
- **Unverified:** picture addresses and sizes, and what IGDB asks for as attribution.

### Prices from IsThereAnyDeal

`ITAD_API_KEY`, from <https://isthereanydeal.com/apps/>. `PRICE_REGIONS=US,PK` are the countries that are always
read; countries of players who were here in the last 30 days and of alerts are added. Described in
<https://github.com/IsThereAnyDeal/API>.

- **They register no new apps at the moment** and expect to again in early 2027. Until then prices stay off, and
  game pages link to Steam instead.
- **Their terms forbid a site that competes with theirs.** Read them and ask before switching this on.
- **Does:** every six hours, one round per country for the whole catalog. A change is a line in the history; there is no
  history from before the first look. After a failure the old prices stay with the time they were checked, and are
  marked as old after a day.
- **Editions:** prices are for the edition behind the game's Steam number, named under the table. Other
  editions are never mixed in.
- **Currency:** shown as the store asks it. Steam sells in Pakistan in US dollars, so that is what it says; PKR
  shows up if a store uses it. Nothing is converted.
- **Free** is one of four things: always free, free to keep for a while, free right now (perhaps only for a
  weekend, the source doesn't say), or a price nobody knows, which is never shown as zero.
- **Alerts** speak when something becomes true, and again only after it wasn't. They arrive on the site, and by
  email for players who switched that on.

### Email

`MAIL_MODE=folder` writes every email to `DATA_DIR/mail` and sends nothing (that is what `start.cmd` uses). To
really send from gamelarpteam@gmail.com: `MAIL_MODE=smtp` and `SMTP_PASSWORD`, an
[app password](https://support.google.com/accounts/answer/185833) of that Google account, which needs 2-Step
Verification. Another mail service also takes `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME` and `MAIL_FROM`. `SITE_URL`
is for the links. Without email there are no confirmation links and no password reset.

Contact messages are saved as before, and a copy goes to gamelarpteam@gmail.com (`gamelarp.mail.team`, and
`src/routes/contact.tsx` for the page), at most 50 a day. Answering it answers the writer.

## Tests

```powershell
npx prettier --check .      # formatting
npm run lint
npx tsc --noEmit
npm test                    # the site's logic
$env:JAVA_HOME = "$PWD\..\tools\jdk-21.0.13.1+2"
..\tools\apache-maven-3.9.16\bin\mvn.cmd "-Dmaven.repo.local=..\tools\m2" -f backend\pom.xml test
```

To run the server's tests on a real MySQL, set `TEST_DB_URL`, `TEST_DB_USERNAME`, `TEST_DB_PASSWORD` and
`TEST_DB_INIT="SET time_zone = '+00:00'"` to an **empty throwaway** database first. They delete every row.

On PostgreSQL: `TEST_DB_URL=jdbc:postgresql://...`, the user, the password and `SPRING_PROFILES_INCLUDE=supabase`.
That also runs `DatabaseCopyTest`. Use a local PostgreSQL for this, never the project on Supabase.

### Browser tests

`e2e/` drives an installed Chrome or Edge, without any extra package. The tests register players and write reviews,
so only ever point them at a throwaway database.

```powershell
node e2e/run.mjs http://127.0.0.1:8090              # everything
node e2e/run.mjs http://127.0.0.1:8090 tracking     # one journey
node e2e/run.mjs http://127.0.0.1:4173/gamelarp preview   # the site without a server, only reads
```

| Variable    | For                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------- |
| `E2E_ADMIN` | email of an administrator with the password `Test-Player-1` (journeys `admin`, `connections`) |
| `E2E_MAIL`  | the server's `DATA_DIR/mail`, to follow links from emails (journey `account`)                 |
| `E2E_FAKE`  | address of the made-up providers (journeys `connections`, `prices`)                           |
| `E2E_SHOTS` | a folder for pictures                                                                         |

The made-up providers are the class `com.gamelarp.FakeProviders` among the server's tests. Its `main` takes a port, and prints
the settings that point the server at it. It is not part of the packaged server.

The catalog against another version: `node scripts/catalog-manifest.mjs`.

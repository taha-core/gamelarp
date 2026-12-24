# GameLarp

A game discovery site: 1,318 games across 8 genres, with pain levels, screenshots, trailers, player reviews
and a contact form. Players can create an account, keep track of what they play and for how long, get
suggestions for what to play next, and, if they want, share it with friends.

- **Frontend:** React 19, TanStack Router and React Query, Tailwind CSS v4, built with Vite. GSAP 3
  animations.
- **Backend:** Spring Boot 3.5 (Java 21) with plain SQL and Spring Security, serving the
  site, the game images and a small JSON API.
- **Database:** MySQL 8.4 on this computer, or [Supabase](#supabase) (PostgreSQL). It holds everything players
  and administrators save.

[docs/gamelarp-expansion.md](docs/gamelarp-expansion.md) is the reference: how things are counted, who may
do what, every setting, the connections to Steam and others, backups and going back to an older version.

## Where things are

| Page                        | What is there                                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Library (`/library`)        | All games, by genre, pain and more under **More filters**. On a phone every filter and the sorting are under **Filters**                |
| A game (`/games/...`)       | Save it, screenshots, trailer, facts, prices, "Can you run it" with a check of your PC, achievements, reviews, discussions, Same energy |
| Compare (`/compare`)        | Two to four games side by side, from the **Compare** button on a game                                                                   |
| What to play next (`/next`) | Suggestions with the reason for each, and a random pick                                                                                 |
| My Library (`/my-library`)  | Your games, wishlist, collections and tags, overview and calendar, year in review, import and export                                    |
| Community (`/community`)    | Feed, friends, discussions, people to play with, leaderboard                                                                            |
| Account (`/account`)        | Profile, settings, notifications, price alerts, achievements, security, connections, your data                                          |
| Admin (`/admin`)            | Staff only: games, home page, messages, reports, players, numbers, log                                                                  |

- **Log in / Create account** is at the right of the menu, or at `/login`. Accounts need a
  username, an email and a password of 8 to 72 characters with an uppercase letter, a lowercase
  letter and a number. Passwords are stored only as bcrypt hashes. An authenticator app can be added.
  **Continue with Steam** or **Discord** needs only a username.
- On any game page, pick a status (Playing, Completed, Plan to play, On hold, Dropped) to add the
  game to your library, or use the button in the corner of any game card. The same menu has the heart,
  the wishlist and "I own it".
- Search from any page with **/** or **Ctrl+K**. It knows short names like "rdr2" and forgives typos.
- A login lasts until the browser closes or after 12 hours without use. It survives a restart of the
  server.
- Anyone can post a review as a guest. Logged in, it can carry your name, and then you can change it.
- Everything about other people is off until somebody switches it on: profiles start private.

Everything that came after the first version can be switched off, all at once or piece by piece. See
[Switches](docs/gamelarp-expansion.md#switches).

## Look and animations

The site is purple and blue. Each page shifts with the game on screen: `src/data/art.json` holds one
page colour per game, bluer for cool art and more purple for warm art. The pain bar runs from blue
(chill) to violet (hardcore). Titles are set in Anybody, a typeface that can be any width, and stretched
to fill their space (`src/lib/fit-title.ts`). The fonts are files in `src/fonts`. The styles are in
`src/styles.css` (colours and sizes) and `src/styles/`.

There are twelve looks, from pure dark and pure white to neon and gold. The site follows the system until
someone uses the palette button in the header (in the menu on phones), then remembers their choice. Text
on game art is light on dark in all of them. Add a new colour to the dark and the light block in
`src/styles.css`. A new look needs its name in `src/lib/theme.ts`, `public/theme.js` and
`SettingsController.java`, and its colours in `src/styles/looks.css`; `theme.test.ts` checks that.

The animations are in `src/motion` and use GSAP 3 (ScrollTrigger and SplitText) with the
browser's view transitions. A clicked card's art grows into the game page's banner, and shrinks back
into the card on the way out. The sideways gallery on the home page and the slight card tilt only run
on wide screens with a mouse.

Animations start switched off when the system asks for reduced motion. On Windows that is
**Settings → Accessibility → Visual effects → Animation effects**. The site then says so and offers
to turn them on, and the **Motion** switch in the footer changes it at any time.

**Pick your pain** on the home page is a level select: five panels, the logo's G in five slabs, a meter, a game
drawn at random and a row of suggestions, all following one pain level. The counts, the games and the links come
from the catalog, so an edit in Admin shows up there. Its colours and picked games are in
`src/data/pain-levels.ts`; [docs/effects.md](docs/effects.md#pick-your-pain) says how it works.

After adding a game's `cover.jpg`, `hero.jpg` and screenshots, run `node scripts/make-art.mjs` (needs
ffmpeg). It makes the smaller WebP copies the pages load and updates `art.json`. Most games only have
the WebP files (`cover.webp`, `hero-1920.webp`, `screenshot-01.webp`, ...), to keep the project small.

The last 1,018 games in `catalog.json` were added on December 24, 2026. Names, studios, dates, play modes,
PC requirements, pictures and trailers are from their Steam pages; the texts are GameLarp's own, and pain
levels, hours and consoles are estimates. Only their covers and a small banner are files here
(`cover-480.webp`, `cover-120.webp`, `hero-960.webp`). The large banner and the screenshots load from
Steam's servers, and only screenshots that Steam shows to all ages are used.

Pages start with a short version of the catalog. Descriptions, requirements, screenshots and trailers come
in 32 small files when a page needs them: `scripts/split-catalog.ts` takes them out at build time and
`src/data/details.ts` puts them back. Call `loadDetails` in the loader of a page that shows them.

The featured games also have a background and a transparent character in front of the title. The same
script makes their copies from the masters in `art/`;
[docs/character-art.md](docs/character-art.md) says where they come from and how to change one. The most
reviewed games beside them have a smaller figure cut out of their banner (`src/data/figures.json`).
The silver logo, the moving backgrounds and the glass are in [docs/effects.md](docs/effects.md).

## Run it

Double-click **`start.cmd`**, or run it from a terminal in this folder:

```
start.cmd
```

The site opens at **http://localhost:8090**. Press **Ctrl+C** in that window to stop the server,
and run **`stop.cmd`** to stop the server and MySQL.

The first run takes a few minutes. It:

1. Downloads portable copies of Java 21, Maven and MySQL 8.4 into `..\tools`, the folder next to
   this one, if they are not there yet (about 500 MB). Each download is checked against a pinned
   checksum. Nothing is installed system-wide, nothing needs admin rights, and deleting `..\tools`
   removes all of it.
2. Creates the MySQL database `gamelarp` with random passwords (see [Database](#database)).
3. Writes `..\tools\gamelarp-local.properties`: the switches (all on), where test emails go, and empty lines for
   the keys of Steam and others. It is yours to edit, and isn't part of the project.
4. Builds the React site and the Spring Boot server.

The first run after an update from the first version also copies the database to `..\tools\backups`, before
the new tables are added.

**The first administrator:** create an account on the site, stop the server, then run
`start.cmd -Admin yourname` once. More are made on the site, under Admin, Players.

Later runs only rebuild what changed. The server then needs 10 to 60 seconds to start, depending
on how busy the computer is. Add `-Rebuild` to force a full
rebuild, or `-NoBrowser` to not open the browser. Set `PORT` to use a port other than 8090.
The site only accepts visitors from this computer; set `GAMELARP_ADDRESS=0.0.0.0` first to open
it from other devices on your network.

You need [Node.js](https://nodejs.org) 20 or newer to build the site. Everything else is
downloaded.

## Develop

Run the backend with `start.cmd`. Then, in a second terminal, run the Vite dev server for instant
reloads while you edit the React code:

```
npm install
npm run dev
```

Open http://localhost:5173. Vite forwards `/api` and `/images` to Spring Boot on port 8090.

| Command                  | What it does                                                            |
| ------------------------ | ----------------------------------------------------------------------- |
| `npm run dev`            | Vite dev server with hot reload (needs the backend running for reviews) |
| `npm run build`          | Builds the site into `backend/src/main/resources/static`                |
| `npm test`               | Frontend unit tests (Vitest)                                            |
| `npm run lint`           | ESLint                                                                  |
| `npx prettier --check .` | Formatting                                                              |
| `npx tsc --noEmit`       | Types                                                                   |
| `mvn test` in `backend/` | Backend tests, against an in-memory database, so no MySQL is needed     |

To run Maven yourself with the portable tools:

```
set JAVA_HOME=%CD%\..\tools\jdk-21.0.13.1+2
..\tools\apache-maven-3.9.16\bin\mvn -Dmaven.repo.local=..\tools\m2 -f backend\pom.xml test
```

In PowerShell:

```powershell
$env:JAVA_HOME = "$PWD\..\tools\jdk-21.0.13.1+2"
..\tools\apache-maven-3.9.16\bin\mvn.cmd "-Dmaven.repo.local=..\tools\m2" -f backend\pom.xml test
```

### The site without a server

`scripts/pages.config.js` builds the browse-only copy for GitHub Pages into `..\pages-preview`. It has the
library, search, comparison, the PC check and suggestions; accounts, reviews and messages say that they are
off. To look at it the way it is published, under `/gamelarp/`:

```
npx vite build --config scripts/pages.config.js
npx vite preview --config scripts/pages.config.js --port 4173 --host 127.0.0.1
```

Then open http://127.0.0.1:4173/gamelarp/. Neither command publishes anything.

### Browser tests

`e2e/` clicks through the site in an installed Chrome or Edge. The tests register players and write
reviews, so point them at a server with a throwaway database, never at your own.

```
node e2e/run.mjs http://127.0.0.1:8090                      all journeys
node e2e/run.mjs http://127.0.0.1:8090 guest tracking       some of them
node e2e/run.mjs http://127.0.0.1:4173/gamelarp preview     the site without a server
```

A few need more than an address; [the reference](docs/gamelarp-expansion.md#browser-tests) lists it.

## How it fits together

```
src/                  React app (pages in src/routes, game data in src/data)
index.html            The page shell Vite builds from
backend/
  pom.xml
  src/main/java/com/gamelarp/
    account/          Accounts, settings, two-factor login, your data (/api/auth, /api/me)
    library/          Each player's library, collections, tags, files (/api/library, /api/me)
    history/, picks/  Overview, year in review, what to play next
    community/        Profiles, friends, feed, discussions, reports
    achievement/      Points, badges, challenges, leaderboard
    review/           Reviews, ratings
    contact/          POST /api/contact
    connect/          Steam, Discord, Epic, IGDB
    price/            Prices, their history, alerts
    admin/, media/    Staff pages and uploads
    notice/           Notifications and email
    catalog/          The games: src/data/catalog.json with what administrators changed on top
    feature/          The switches
    security/, setup/ Logins, CSRF protection, security headers, database start
    web/              Serves the site and images; turns errors into {"message": "..."}
  src/main/resources/
    application.properties
    db/migration/     The MySQL tables, in numbered steps that run once each (Flyway)
    db/postgresql/    The same tables for Supabase
    public/images/    The game art (cover, hero and screenshots per game, plus WebP copies)
    static/           The built React site (generated by `npm run build`; not edited by hand)
e2e/                  Browser tests
art/                  Full-size backgrounds and characters of the featured games (not served)
scripts/              start, stop, backup and tool setup (PowerShell); make-art.mjs for the WebP copies;
                      catalog-manifest.mjs checks the games and their pictures
```

Spring Boot serves everything from one address:

- `/api/...` is the JSON API.
- Games, genres and comparisons have their own title, text and picture for Discord and search engines, which
  don't run the site (`PlainPages.java`). `/sitemap.xml` and `/robots.txt` come from there too.
- `/images/...` is the game art, cached by browsers for 7 days. `/media/...` is what was uploaded.
- `/assets/...` holds the site's JavaScript and CSS. File names change on every build, so browsers
  cache them for a year.
- Any other address, such as `/games/elden-ring`, returns the React app. React then shows the right
  page, so links and refreshes work on every page.

### API

| Method & path                    | Body / result                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------- |
| `GET /api/games/{slug}/reviews`  | Published reviews, newest first. Unknown game: 404                                |
| `POST /api/games/{slug}/reviews` | `{rating, vibe, authorName, hoursPlayed, body, containsSpoilers}`; returns 201    |
| `POST /api/contact`              | `{name, email, message}`; returns 201                                             |
| `GET /api/auth/me`               | `{authenticated, user}`, where user is `{id, username, email, createdAt}` or null |
| `POST /api/auth/register`        | `{username, email, password, confirmPassword}`; returns 201 with the user         |
| `POST /api/auth/login`           | Form fields `email` and `password`; returns the user, or 401                      |
| `POST /api/auth/logout`          | Ends the login                                                                    |
| `GET /api/library`               | Your games, newest first: `[{gameSlug, status, hoursPlayed, notes, addedAt, …}]`  |
| `POST /api/library`              | `{gameSlug, status, hoursPlayed?, notes?}`; returns 201. Already there: 409       |
| `PATCH /api/library/{slug}`      | Any of `{status, hoursPlayed, notes}`                                             |
| `DELETE /api/library/{slug}`     | Removes the game; returns 204                                                     |

Those are the original ones, and they still work the same way. What came later:

| Addresses                                                          | For                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `/api/features`, `/api/catalog`, `/api/ratings`, `/api/prices/...` | Anyone: switches, changed games, average ratings, prices     |
| `/api/players/...`, `/api/threads/...`, `/api/shared/{token}`      | Anyone, as far as the owner allows                           |
| `/api/library/{slug}/sessions`, `.../runs`, `.../restore`          | The player's own library                                     |
| `/api/me/...`                                                      | The logged-in player: settings, collections, friends, alerts |
| `/api/staff/...`                                                   | Moderators and administrators                                |
| `/api/admin/...`                                                   | Administrators                                               |

Invalid input gets `400 {"message": "..."}`, with the same wording the forms show. The library
needs a login (`401` without one), and each player only ever sees their own.

Every POST, PATCH and DELETE must carry the `XSRF-TOKEN` cookie's value in an `X-XSRF-TOKEN`
header (`403` otherwise). API responses set the cookie; the site's `src/lib/api.ts` does this for
you. Another site can't read the cookie, so it can't forge a request.

## Database

MySQL runs from `..\tools\mysql-8.4.13-winx64` and keeps its data in `..\tools\mysql-data`. It only
accepts connections from this computer (127.0.0.1, port 3306).

- **App login** (user `gamelarp`, access to the `gamelarp` database only):
  `..\tools\gamelarp-db.properties`
- **Root login:** `..\tools\mysql-root.cnf`

To copy it, uploaded pictures included, to `..\tools\backups` while it runs:

```
powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
```

[The reference](docs/gamelarp-expansion.md#restore) says how to put a copy back.

To open a MySQL prompt:

```
..\tools\mysql-8.4.13-winx64\bin\mysql --defaults-extra-file=..\tools\mysql-root.cnf gamelarp
```

Some useful queries:

```sql
SELECT id, username, email, created_at FROM users;
SELECT u.username, l.game_slug, l.status, l.hours_played FROM library_entries l JOIN users u ON u.id = l.user_id;
DELETE FROM users WHERE email = 'someone@example.com';   -- also deletes their library
SELECT * FROM contact_messages ORDER BY created_at DESC;
SELECT game_slug, author_name, rating, body FROM reviews ORDER BY created_at DESC;
UPDATE reviews SET is_published = FALSE WHERE id = 42;   -- hide a review without deleting it
```

Reviews, messages, players and games can also be managed on the site, under Admin.

To start over with an empty database, run `stop.cmd`, delete `..\tools\mysql-data`, and run
`start.cmd` again.

To use a different MySQL server, set `DB_URL`, `DB_USERNAME` and `DB_PASSWORD` before starting the
jar:

```
java -jar backend\target\gamelarp.jar
```

### Supabase

[Supabase](https://supabase.com) can hold the database instead of this computer. Only the database moves:
logins, the API and uploaded pictures stay with GameLarp's own server.

1. Create a project on supabase.com and keep its **database password**.
2. Click **Connect** at the top of the project and pick the **Session pooler** (port 5432). The direct
   connection only works on networks with IPv6, and the transaction pooler (port 6543) doesn't suit this
   server.
3. Note its **host** (like `aws-1-eu-central-1.pooler.supabase.com`) and **user** (like
   `postgres.abcdefghijklmnop`).
4. Add these lines to `..\tools\gamelarp-local.properties`. That file is not part of the project, so the
   password stays out of Git:

   ```
   spring.profiles.active=supabase
   DB_URL=jdbc:postgresql://HOST:5432/postgres?sslmode=require
   DB_USERNAME=USER
   DB_PASSWORD=PASSWORD
   ```

5. Stop the site and run `start.cmd -CopyToSupabase` once. It creates the tables and copies everything from
   the MySQL on this computer, which it only reads. Plain `start.cmd` uses Supabase from then on, and
   doesn't start MySQL. To begin with an empty database, leave the copying out.

To go back, put a `#` in front of `spring.profiles.active`: MySQL still has what it had on the day of the copy.

- **Where the tables are:** in the schema `gamelarp`, which the Table Editor's schema list shows. Don't add it
  to "Exposed schemas" in the Data API's settings: that would put emails and password hashes on the web.
- **Backups:** Supabase's daily ones start with the Pro plan, and `scripts\backup.ps1` only knows MySQL. On the
  Free plan, export the data yourself with `supabase db dump`.
- **Free plan:** 500 MB, and a project nobody uses for a week is paused until you resume it.
- `sslmode=require` encrypts the connection. To check the server's certificate as well, download it under
  Database Settings, SSL Configuration, and use `sslmode=verify-full&sslrootcert=C:/path/to/it.crt`.

## Put it online

**[Supabase](https://supabase.com)** holds the database, and either **[Vercel](https://vercel.com)** or
**[Render](https://render.com)** runs the site from this GitHub repository. Both build the same
`Dockerfile`, and both have a free plan that puts the site to sleep: Vercel after 5 minutes without
visitors, Render after 15. The next visit wakes it, which takes about a minute on Render. Accounts,
libraries, reviews and logins are in the database and stay.

### 1. Create the database (Supabase)

Steps 1 to 3 of [Supabase](#supabase). Pick **Central EU (Frankfurt)**, to match `fra1` in `vercel.json` and
`region: frankfurt` in `render.yaml`. The database settings are then:

| Setting                  | Value                                                            |
| ------------------------ | ---------------------------------------------------------------- |
| `SPRING_PROFILES_ACTIVE` | `supabase`                                                       |
| `DB_URL`                 | `jdbc:postgresql://HOST:5432/postgres?sslmode=require`           |
| `DB_USERNAME`            | the user of the session pooler, like `postgres.abcdefghijklmnop` |
| `DB_PASSWORD`            | the database password                                            |

**TiDB Cloud** (MySQL-compatible) works too: leave `SPRING_PROFILES_ACTIVE` empty and use
`jdbc:mysql://HOST:4000/gamelarp?createDatabaseIfNotExist=true&sslMode=VERIFY_IDENTITY&serverTimezone=UTC&characterEncoding=UTF-8`.
`scripts/deploy-azure.ps1` still expects TiDB.

### 2. Create the site

#### On Vercel

1. Sign up at [vercel.com](https://vercel.com) with GitHub, click **Add New → Project** and import the
   `gamelarp` repository. `vercel.json` makes it build the `Dockerfile`; leave the build settings alone.
2. Under **Environment Variables**, paste this with your own database values, for **Production** only, so
   that a preview of another branch can't touch the real database:

   ```
   SPRING_PROFILES_ACTIVE=supabase
   DB_URL=jdbc:postgresql://HOST:5432/postgres?sslmode=require
   DB_USERNAME=USER
   DB_PASSWORD=PASSWORD
   DB_POOL=3
   PORT=8090
   DATA_DIR=/tmp/gamelarp
   SERVER_FORWARD_HEADERS_STRATEGY=framework
   SERVER_SERVLET_SESSION_COOKIE_SECURE=true
   FEATURES=true
   SITE_URL=https://YOUR-PROJECT.vercel.app
   ```

3. Click **Deploy**. Every push to `main` deploys again.

What is different there:

- Running a `Dockerfile` is a beta feature of Vercel, and its free plan is for personal or non-commercial use.
- Jobs that run by themselves (points, prices, Steam) only run while somebody uses the site.
- Vercel may run several copies of the server. Each counts wrong passwords for itself, and a change made
  under Admin, Games reaches the others within half a minute.
- The server sleeps when nobody visits. Vercel answers with its last copy of a page and of the catalog, so the
  site still opens at once, and wakes the server meanwhile. The first visitor after a change under Admin can
  therefore see the old version once.

#### On Render

1. Sign up at [render.com](https://render.com) with GitHub, and let Render see the `gamelarp`
   repository.
2. Click **New → Blueprint** and pick the repository. Render reads `render.yaml`: one free web
   service built from the `Dockerfile`.
3. Paste the four database settings when asked, then click **Apply**.

The first build takes about 5 to 10 minutes. The site then runs at
`https://gamelarp.onrender.com`, or a similar address if that name is taken. Every push to `main`
deploys again.

To read contact messages or manage accounts online, open the **SQL Editor** in Supabase and use the
queries from [Database](#database) with the schema in front, for example
`SELECT * FROM gamelarp.contact_messages;`.

**Newer parts:** they are off until `FEATURES` is `true`, in `render.yaml` for Render. Email needs
`MAIL_MODE=smtp` and `SMTP_PASSWORD`. [The reference](docs/gamelarp-expansion.md#other-services) has every setting.

**Other regions:** pick another Supabase region (for example Singapore, Oregon or N. Virginia), and set
`region:` in `render.yaml` to the nearest Render region (`singapore`, `oregon` or `virginia`) before
creating the Blueprint.

**Differences from MySQL:** TiDB compares text case-sensitively by default and doesn't enforce the
`CHECK` constraints in `db/migration`. The API checks every value first and compares usernames and
emails ignoring case, so the site behaves the same. CI tests the Docker image against TiDB to keep
it that way.

### Checks (CI)

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main`:

- **Site:** formatting, lint, types and tests.
- **Server:** the Spring Boot tests, on an in-memory database and on PostgreSQL 17, which Supabase runs.
- **Docker image:** builds the image Render deploys, runs it with 512 MB of memory (like Render's
  free tier) against MySQL 8.4 and then TiDB, and checks it end to end with
  `.github/smoke-test.mjs`: pages, security headers, CSRF, accounts, the library, reviews, a
  restart, and deleting a user.

## Notes

- This is a single-page app: the browser builds each page with JavaScript, so the server sends no
  pre-rendered HTML. Search engines that don't run JavaScript only see the page shell. The earlier
  hosted version rendered pages on the server; the trade-off is a much simpler setup that needs
  nothing but Java and MySQL.
- Fonts, scripts and small pictures come from this server. The large banners and screenshots of most games
  load from Steam's servers, which see the visitor's address like any site does. Without them the small
  banner stays. Trailers play from Steam once somebody clicks play.
- A password reset needs email. On your own computer nothing is sent: the emails are files in
  `..\tools\gamelarp-data\mail`.

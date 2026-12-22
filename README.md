# GameLarp

A game discovery site: 300 games across 8 genres, with pain levels, screenshots, player reviews and a
contact form. Players can create an account and keep their own library of the games they're playing,
have finished, plan to play, put on hold or dropped.

- **Frontend:** React 19, TanStack Router and React Query, Tailwind CSS v4, built with Vite. GSAP 3
  animations.
- **Backend:** Spring Boot 3.5 (Java 21) with Spring Data JPA and Spring Security, serving the
  site, the game images and a small JSON API.
- **Database:** MySQL 8.4, holding accounts, libraries, reviews and contact messages.

## Accounts and My Library

- **Log in / Create account** is at the right of the menu, or at `/login`. Accounts need a
  username, an email and a password of 8 to 72 characters with an uppercase letter, a lowercase
  letter and a number. Passwords are stored only as bcrypt hashes.
- On any game page, pick a status (Playing, Completed, Plan to play, On hold, Dropped) to add the
  game to your library, or use the button in the corner of any game card. Your status then shows on
  that game's card everywhere on the site.
- Search from any page with **/** or **Ctrl+K**.
- **My Library** (`/my-library`, or your name in the menu) lists your games with counts per status
  and hours logged. Click a status to filter by it, search by title, developer or genre,
  sort five ways, change a game's status, edit hours and notes, or remove a game (with Undo).
- A login lasts until the browser closes or after 12 hours without use. Logins are kept in the
  server's memory, so restarting the server logs everyone out; libraries are kept in MySQL.
- Reviews stay anonymous: anyone can post one, logged in or not.

## Look and animations

The site is purple and blue. Each page shifts with the game on screen: `src/data/art.json` holds one
page colour per game, bluer for cool art and more purple for warm art. The pain bar runs from blue
(chill) to violet (hardcore). Titles are set in Anybody, a typeface that can be any width, and stretched
to fill their space (`src/lib/fit-title.ts`). The fonts are files in `src/fonts`. The styles are in
`src/styles.css` (colours and sizes) and `src/styles/`.

There is a light and a dark theme. The site follows the system until someone uses the sun or moon button
in the header (in the menu on phones), then remembers their choice. Text on game art is light on dark in
both. Add a new colour to both themes in `src/styles.css`.

The animations are in `src/motion` and use GSAP 3 (ScrollTrigger and SplitText) with the
browser's view transitions. A clicked card's art grows into the game page's banner, and shrinks back
into the card on the way out. The sideways gallery on the home page and the slight card tilt only run
on wide screens with a mouse.

Animations start switched off when the system asks for reduced motion. On Windows that is
**Settings → Accessibility → Visual effects → Animation effects**. The site then says so and offers
to turn them on, and the **Motion** switch in the footer changes it at any time.

After adding a game's `cover.jpg`, `hero.jpg` and screenshots, run `node scripts/make-art.mjs` (needs
ffmpeg). It makes the smaller WebP copies the pages load and updates `art.json`. Most games only have
the WebP files (`cover.webp`, `hero-1920.webp`, `screenshot-01.webp`, ...), to keep the project small.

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
3. Builds the React site and the Spring Boot server.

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
| `mvn test` in `backend/` | Backend tests, against an in-memory database, so no MySQL is needed     |

To run Maven yourself with the portable tools:

```
set JAVA_HOME=%CD%\..\tools\jdk-21.0.13.1+2
..\tools\apache-maven-3.9.16\bin\mvn -Dmaven.repo.local=..\tools\m2 -f backend\pom.xml test
```

## How it fits together

```
src/                  React app (pages in src/routes, game data in src/data/catalog.json)
index.html            The page shell Vite builds from
backend/
  pom.xml
  src/main/java/com/gamelarp/
    account/          Accounts: register, current user (/api/auth/...)
    library/          Each player's library (/api/library)
    security/         Spring Security: logins, CSRF protection, security headers
    review/           GET and POST /api/games/{slug}/reviews
    contact/          POST /api/contact
    catalog/          Reads src/data/catalog.json, so the API knows which games exist
    web/              Serves the site and images; turns errors into {"message": "..."}
  src/main/resources/
    application.properties
    schema.sql        The MySQL tables, created on start if missing
    public/images/    The game art (cover, hero and screenshots per game, plus WebP copies)
    static/           The built React site (generated by `npm run build`; not edited by hand)
scripts/              start, stop and tool setup (PowerShell); make-art.mjs for the WebP copies
```

Spring Boot serves everything from one address:

- `/api/...` is the JSON API.
- `/images/...` is the game art, cached by browsers for 7 days.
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

To start over with an empty database, run `stop.cmd`, delete `..\tools\mysql-data`, and run
`start.cmd` again.

To use a different MySQL server, set `DB_URL`, `DB_USERNAME` and `DB_PASSWORD` before starting the
jar:

```
java -jar backend\target\gamelarp.jar
```

## Put it online

The free setup: **[Render](https://render.com)** runs the site from this GitHub repository, and
**[TiDB Cloud](https://tidbcloud.com)** (Starter plan, MySQL-compatible) holds the database.
Neither needs a credit card.

- **Render's free tier sleeps after 15 minutes without visitors.** The next visit wakes the site,
  which takes about a minute. Logins live in the server's memory, so sleeping or redeploying logs
  everyone out. Accounts, libraries and reviews are in the database and stay.
- **TiDB Cloud's free allowance** is 5 GiB of storage and 50 million request units a month, far
  more than this site uses.

### 1. Create the database (TiDB Cloud)

1. Sign up at [tidbcloud.com](https://tidbcloud.com) and create a **Starter** instance. Pick
   **AWS, Frankfurt (eu-central-1)**, to match `region: frankfurt` in `render.yaml`.
2. On the instance's page, click **Connect**. Keep the public endpoint, click **Generate
   Password**, and copy the password: it is shown only once.
3. Note the **host** (like `gateway01.eu-central-1.prod.aws.tidbcloud.com`) and the **user** (like
   `2abcDEF3ghi.root`). Your database settings are then:

   | Setting       | Value                                                                                                                              |
   | ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
   | `DB_URL`      | `jdbc:mysql://HOST:4000/gamelarp?createDatabaseIfNotExist=true&sslMode=VERIFY_IDENTITY&serverTimezone=UTC&characterEncoding=UTF-8` |
   | `DB_USERNAME` | the user, without quotes                                                                                                           |
   | `DB_PASSWORD` | the generated password                                                                                                             |

   Replace `HOST` with your host. The site creates the `gamelarp` database and its tables on first
   start. The connection is encrypted and the server's certificate is checked.

### 2. Create the site (Render)

1. Sign up at [render.com](https://render.com) with GitHub, and let Render see the `gamelarp`
   repository.
2. Click **New → Blueprint** and pick the repository. Render reads `render.yaml`: one free web
   service built from the `Dockerfile`.
3. Paste the three database settings when asked, then click **Apply**.

The first build takes about 5 to 10 minutes. The site then runs at
`https://gamelarp.onrender.com`, or a similar address if that name is taken. Every push to `main`
deploys again.

To read contact messages or manage accounts online, open **SQL Editor** in TiDB Cloud and use the
queries from [Database](#database), for example `SELECT * FROM gamelarp.contact_messages;`.

**Other regions:** pick a TiDB region (for example Singapore, Oregon or N. Virginia), and set
`region:` in `render.yaml` to the nearest Render region (`singapore`, `oregon` or `virginia`) before
creating the Blueprint.

**Differences from MySQL:** TiDB compares text case-sensitively by default and doesn't enforce the
`CHECK` constraints in `schema.sql`. The API checks every value first and compares usernames and
emails ignoring case, so the site behaves the same. CI tests the Docker image against TiDB to keep
it that way.

### Checks (CI)

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main`:

- **Site:** formatting, lint, types and tests.
- **Server:** the Spring Boot tests.
- **Docker image:** builds the image Render deploys, runs it with 512 MB of memory (like Render's
  free tier) against MySQL 8.4 and then TiDB, and checks it end to end with
  `.github/smoke-test.mjs`: pages, security headers, CSRF, accounts, the library, reviews, a
  restart, and deleting a user.

## Notes

- This is a single-page app: the browser builds each page with JavaScript, so the server sends no
  pre-rendered HTML. Search engines that don't run JavaScript only see the page shell. The earlier
  hosted version rendered pages on the server; the trade-off is a much simpler setup that needs
  nothing but Java and MySQL.
- Fonts load from Google Fonts. Everything else, images included, is served by Spring Boot.
- There is no password reset: the site sends no email. To reset a password, delete the account in
  MySQL (see above) and register again.

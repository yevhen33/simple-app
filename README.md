# Simple app

A small social app written in vanilla TypeScript, with no UI framework. It is a single-page app with hash routing: each route renders its own view.

Users can:

- register and sign in;
- add, edit and delete posts, and page and filter the feed;
- edit their profile;
- comment on posts, reply to comments, and like both;
- upload photos and apply filters to them (blur, grayscale, sepia, …);
- chat live, with 30 days of history, and make video calls;
- get live notifications about likes, comments and replies;
- report posts and comments, which moderators review.

## Stack

| Layer    | Tech                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| Client   | TypeScript, Vite, Sass, socket.io-client, PeerJS                                            |
| Server   | Node 22+ (runs `.ts` natively), Express 5, Mongoose 9 / MongoDB                             |
| Uploads  | multer 2 (images only, 5 MB max), Jimp for filters                                          |
| Realtime | socket.io (chat, online count, WebRTC signalling)                                           |
| Quality  | Vitest + jsdom + supertest + mongodb-memory-server, ESLint, Prettier, husky, GitHub Actions |

## Getting started

You need Node.js 22.22+ and MongoDB: either your own, or Docker, and then `npm run dev:db` starts one for you.

```bash
npm install
cp .env.example .env   # adjust PORT / MONGODB_URI; SESSION_SECRET is required in production
npm run dev            # API on :5000, Vite dev server on http://localhost:7000
```

With Docker, one command starts MongoDB (in the `simple-app-mongo` container, data kept in the `simple-app-mongo-data` volume) and then the app:

```bash
npm run dev:db         # Ctrl+C stops the app; MongoDB keeps running
npm run db:down        # stop MongoDB
```

Production:

```bash
npm run build          # type-check and bundle the client into dist/
npm start              # serves the API, uploads and dist/ on PORT
```

In production the session cookie is `Secure`, so the app must be reached over HTTPS (set `TRUST_PROXY` behind a reverse proxy). To try `npm start` on plain `http://localhost`, set `SECURE_COOKIE=false`.

## Deploy

A multi-stage `Dockerfile` builds the client and runs the server as the unprivileged `node` user:

```bash
docker build -t simple-app .
docker run -d --name simple-app -p 5000:5000 \
  -e MONGODB_URI=mongodb://db.example.internal:27017/simple-app \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e TRUST_PROXY=1 \
  -v simple-app-uploads:/app/uploads \
  simple-app
```

- Put it behind a reverse proxy that terminates HTTPS (the session cookie is `Secure`) and set `TRUST_PROXY` to the number of proxies. HSTS is sent in that setup.
- **Run exactly one instance.** Part of the state lives in the process or on its disk, so a second instance behind a load balancer would break things quietly:
  - rate limits (sign-in, sign-up, uploads, posts, comments, likes, filters, password guesses) and the chat limit are counted in memory. Each instance would count on its own, and a restart resets them;
  - the online list, chat messages, notifications, video-call rooms and closing sockets on sign-out reach only clients of the same instance: socket.io has no shared adapter, and neither has the PeerJS server;
  - filters on one photo take turns through a lock in memory.

  Deploy by replacing the instance, not by running the old and the new one side by side. To scale out, you would need a shared rate-limit store, a socket.io adapter, a shared signalling server and object storage for uploads.

- `uploads/` (or `UPLOADS_DIR`) holds user images: it must be a persistent volume. Without one, every new container starts with broken images. Back it up together with MongoDB.
- `ADMIN_EMAILS` lists the moderators' logins, separated by commas. The rights apply once that account has confirmed its email.
- `GET /health` answers 200 while the process is up and MongoDB is connected, 503 otherwise; the image's `HEALTHCHECK` uses it.
- On `SIGTERM` (e.g. `docker stop`) the server stops accepting connections, lets requests in flight finish (up to 10 s), closes the chat sockets and MongoDB, then exits.
- Video calls use the app's own PeerJS signalling server at `/peerjs` (signed-in users only). For calls across networks, run a TURN server such as coturn and set `TURN_URLS` plus `TURN_SECRET` (coturn `use-auth-secret` / `static-auth-secret`), or fixed `TURN_USERNAME` / `TURN_CREDENTIAL`. Without TURN, calls behind symmetric NAT (many mobile and corporate networks) fail.
- New accounts confirm their email from a 24-hour link before they can post, comment or chat; accounts made before confirmation existed count as confirmed (a start-up migration). Email (password reset, confirmation) goes through `SMTP_URL` (e.g. `smtps://user:pass@smtp.example.com:465`) from `MAIL_FROM`; links point to `PUBLIC_URL`, which is required in production once SMTP is set. Without `SMTP_URL` the email is written to the server log instead (and to `MAIL_OUTBOX_FILE` as JSON lines when set), which is enough to try it locally.
- Logs are JSON lines on stdout (pino), one per request with its `X-Request-Id` (taken from the proxy when it sends one). `LOG_LEVEL` sets the level (`info` by default).

## Scripts

| Script                              | What it does                                             |
| ----------------------------------- | -------------------------------------------------------- |
| `npm run dev`                       | Server (with `--watch`) and Vite together                |
| `npm run dev:db`                    | Start MongoDB in Docker, then `npm run dev`              |
| `npm run db:up` / `npm run db:down` | Start / stop the MongoDB container                       |
| `npm test`                          | All client and server tests                              |
| `npm run test:coverage`             | Tests with a v8 coverage report                          |
| `npm run test:e2e`                  | Playwright browser tests (run `npm run build` first)     |
| `npm run check`                     | Typecheck, lint, format check and tests (also run in CI) |
| `npm run lint` / `npm run format`   | ESLint and Prettier                                      |

The server tests start an in-memory MongoDB, so they need no database. On the first run they download a MongoDB binary.

The e2e tests (`e2e/`) start the production server against an in-memory MongoDB and a temporary uploads folder, then drive Chromium with a fake camera: sign-up, login, a post, likes, comments, chat and video between two users, the theme toggle. Install the browser once with `npx playwright install chromium`.

## Project layout

```
index.html            app shell (Vite entry)
public/img            icons and placeholder images
src/main.ts           client bootstrap
src/modules/          router, services (API, forms, chat), views and templates
src/sass/             styles (Sass modules)
server/index.ts       connects to MongoDB, runs data migrations, starts HTTP + socket.io
server/app.ts         Express app factory: middleware, /api routers, static files, errors
server/routes/        /api routes by resource (session, users, uploads, posts, comments)
server/migrations/    idempotent data migrations run on every start
server/socket.ts      chat, online users and video-call signalling
server/models/        Mongoose schemas
server/lib/           sessions and auth, password hashing, safe upload handling, HTTP errors
```

## API

JSON in and out (multipart for image uploads). Every route but sign-up, login and the
sign-up photo upload needs a session. Lists take `?page=&limit=` (20 by default, at most 50).

| Method and path                                                             | What it does                                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `POST /api/session` · `DELETE /api/session` · `GET /api/me`                 | log in (401 on a wrong password), log out, who am I                                                 |
| `GET /api/ice-servers`                                                      | STUN/TURN servers for video calls                                                                   |
| `POST /api/password-resets` · `POST /api/password-resets/:token`            | email a one-hour, one-time reset link (always 202) · set the new password (signs out every session) |
| `POST /api/email-confirmations` · `POST /api/email-confirmations/:token`    | email the confirmation link again (signed in, 5 an hour) · confirm the address (no session needed)  |
| `POST /api/users` · `GET /api/users`                                        | sign up (409 when the login is taken) · everyone else, public profiles                              |
| `GET`, `PATCH`, `DELETE /api/users/:id`                                     | a profile (full only for yourself) · change or delete your own                                      |
| `POST /api/uploads`                                                         | store an image (field `image`), answers `{ "name": "…" }`                                           |
| `DELETE /api/uploads/:name`                                                 | delete your photo                                                                                   |
| `POST`, `DELETE /api/uploads/:name/filters`                                 | apply a filter (`{ "filter": "invert" }`) · restore the original                                    |
| `GET /api/posts` · `GET /api/posts/count`                                   | the feed with `commentCount` (`?order=newest\|oldest&author=<id>`) · how many                       |
| `POST /api/posts` · `GET`, `PATCH`, `DELETE /api/posts/:id`                 | create · read, edit or delete your own                                                              |
| `GET`, `PUT`, `DELETE /api/posts/:id/likes`                                 | who liked it · like · take the like back                                                            |
| `GET`, `POST /api/posts/:id/comments` · `GET /api/posts/:id/comments/count` | a page of comments with their replies · comment or reply (`parentId`) · how many                    |
| `GET`, `PATCH`, `DELETE /api/comments/:id`                                  | read, edit or delete your own comment                                                               |
| `GET`, `PUT`, `DELETE /api/comments/:id/likes`                              | who liked it · like · take the like back                                                            |

## Security notes

- Passwords are hashed with bcrypt and the API never returns them. The client keeps no user data in `localStorage`: it asks `/api/me` who is signed in on start-up and never sends its own id to say who is acting.
- Uploaded files get generated names. Delete and filter requests can only touch files inside `uploads/`.
- User content is HTML-escaped before rendering, so posts, comments, names and chat messages cannot inject markup.
- Logging in starts a server-side session (stored in MongoDB) behind an `httpOnly`, `SameSite=Lax` cookie, `Secure` in production. Every `/api` route except register, login, logout and the sign-up photo upload needs that session, and the acting user (post author, comment author, likes) is taken from it, never from the request body.
- The chat socket uses the same session: connections without one are refused, the sender of every message comes from the session, and logging out or deleting the account closes open sockets.
- Login, registration and anonymous uploads are rate-limited per IP. Behind a reverse proxy, set `TRUST_PROXY` so both the limits and the `Secure` cookie see the real client.
- Users can change or delete only their own profile, posts, comments and images (403 otherwise). An upload belongs to whoever uses it as their photo or post image, and a record cannot be pointed at an image someone else already uses. The All Users page is read-only and shows only names and photos: other people's logins (their emails) and personal data are never sent to the client.

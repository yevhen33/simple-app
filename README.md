# Simple app

A small social app written in vanilla TypeScript, with no UI framework. It is a single-page app with hash routing: each route renders its own view.

Users can:

- register and sign in;
- add, edit and delete posts, and page and filter the feed;
- edit their profile;
- comment on posts, reply to comments, and like both;
- upload photos and apply filters to them (blur, grayscale, sepia, …);
- chat live and make video calls. The chat is not saved and its history is gone when you leave.

## Stack

| Layer    | Tech                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| Client   | TypeScript, Vite, Sass, socket.io-client, PeerJS                                            |
| Server   | Node 22+ (runs `.ts` natively), Express 5, Mongoose 9 / MongoDB                             |
| Uploads  | multer 2 (images only, 5 MB max), Jimp for filters                                          |
| Realtime | socket.io (chat, online count, WebRTC signalling)                                           |
| Quality  | Vitest + jsdom + supertest + mongodb-memory-server, ESLint, Prettier, husky, GitHub Actions |

## Getting started

You need Node.js 22.22+ and a running MongoDB.

```bash
npm install
cp .env.example .env   # adjust PORT / MONGODB_URI if needed
npm run dev            # API on :5000, Vite dev server on http://localhost:7000
```

Production:

```bash
npm run build          # type-check and bundle the client into dist/
npm start              # serves the API, uploads and dist/ on PORT
```

## Scripts

| Script                            | What it does                                             |
| --------------------------------- | -------------------------------------------------------- |
| `npm run dev`                     | Server (with `--watch`) and Vite together                |
| `npm test`                        | All client and server tests                              |
| `npm run test:coverage`           | Tests with a v8 coverage report                          |
| `npm run check`                   | Typecheck, lint, format check and tests (also run in CI) |
| `npm run lint` / `npm run format` | ESLint and Prettier                                      |

The server tests start an in-memory MongoDB, so they need no database. On the first run they download a MongoDB binary.

## Project layout

```
index.html            app shell (Vite entry)
public/img            icons and placeholder images
src/main.ts           client bootstrap
src/modules/          router, services (API, forms, chat), views and templates
src/sass/             styles (Sass modules)
server/index.ts       connects to MongoDB, starts HTTP + socket.io
server/app.ts         Express app factory with every /api route
server/socket.ts      chat, online users and video-call signalling
server/models/        Mongoose schemas
server/lib/           password hashing, safe upload handling, HTTP errors
```

## Security notes

- Passwords are hashed with bcrypt. The API never returns them, and they are never kept in `localStorage`.
- Uploaded files get generated names. Delete and filter requests can only touch files inside `uploads/`.
- User content is HTML-escaped before rendering, so posts, comments, names and chat messages cannot inject markup.
- The API still has no sessions or authorization, so any client can call any endpoint. Add real auth (session cookies or JWT) before you expose the app publicly.

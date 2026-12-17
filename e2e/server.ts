/**
 * The production server against a throwaway in-memory MongoDB and uploads folder,
 * for the Playwright tests. Expects a built client (`npm run build`).
 */
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MODERATOR_LOGIN, OUTBOX_FILE } from './outbox.ts';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('e2e');
process.env.UPLOADS_DIR = await mkdtemp(path.join(tmpdir(), 'simple-app-e2e-'));
process.env.NODE_ENV = 'production';
process.env.SESSION_SECRET ??= 'e2e-session-secret';
// Plain http on localhost
process.env.SECURE_COOKIE = 'false';
// Two browsers on one machine find each other without a STUN server
process.env.STUN_URLS = '';
// Every test signs up its own users from the same address
process.env.AUTH_RATE_LIMIT = '1000';
// The moderator the tests sign in as
process.env.ADMIN_EMAILS = MODERATOR_LOGIN;
// The tests read confirmation links from here, as a user would from their inbox
process.env.MAIL_OUTBOX_FILE = OUTBOX_FILE;
await writeFile(OUTBOX_FILE, '');

await import('../server/index.ts');

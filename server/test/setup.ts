import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { NotificationPayload } from '../lib/notifications.ts';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import type { Express } from 'express';
import supertest, { type Agent } from 'supertest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { createApp } from '../app.ts';
import { createSessionMiddleware } from '../lib/auth.ts';
import type { Email } from '../lib/mail.ts';
import { User } from '../models/User.ts';

/** Call after the in-memory MongoDB is connected: sessions are stored there. */
export function testSession(secureCookie = false) {
  return createSessionMiddleware({ secret: 'test-session-secret', secureCookie });
}

export interface TestApp {
  app: Express;
  /** Anonymous client: no session cookie. */
  request: ReturnType<typeof supertest>;
  uploadsDir: string;
  /** Emails the app sent during the current test. */
  outbox: Email[];
  /** Notifications pushed live during the current test, with their recipient. */
  pushed: Array<{ recipient: string; data: NotificationPayload }>;
}

/** Starts an in-memory MongoDB and a fresh app per test file; wipes data after each test. */
export function setupTestApp({ adminEmails = [] }: { adminEmails?: string[] } = {}) {
  const ctx = { outbox: [], pushed: [] } as unknown as TestApp;
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    ctx.uploadsDir = await mkdtemp(path.join(tmpdir(), 'simple-app-uploads-'));
    ctx.app = createApp({
      uploadsDir: ctx.uploadsDir,
      sessionMiddleware: testSession(),
      // Tests log in far more often than a person would
      authRateLimit: { limit: 10_000, windowMs: 60_000 },
      mailer: {
        send: async email => {
          ctx.outbox.push(email);
        }
      },
      publicUrl: 'https://app.example',
      adminEmails,
      pushNotification: (recipient, data) => ctx.pushed.push({ recipient, data })
    });
    ctx.request = supertest(ctx.app);
  });

  afterEach(async () => {
    ctx.outbox.length = 0;
    ctx.pushed.length = 0;
    await mongoose.connection.db?.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
    await rm(ctx.uploadsDir, { recursive: true, force: true });
  });

  return ctx;
}

/**
 * Signs up through the API. The address counts as confirmed unless `confirmed` is false,
 * as if the user had opened the emailed link: most tests are not about confirmation.
 */
export async function registerUser(
  request: ReturnType<typeof supertest>,
  overrides: Record<string, string> = {},
  { confirmed = true }: { confirmed?: boolean } = {}
) {
  const fields = { login: 'ann@example.com', name: 'Ann', password: 'secret123', ...overrides };
  const req = request.post('/api/users');
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  const res = await req;
  const user = res.body as { _id: string; login: string; name: string };
  if (confirmed && res.status === 201) {
    await User.updateOne({ _id: user._id }, { emailVerified: true });
  }
  return user;
}

/** Puts a file into the uploads folder, as `/api/upload-img` would; returns the stored name. */
export async function placeUpload(ctx: TestApp, name: string): Promise<string> {
  await writeFile(path.join(ctx.uploadsDir, name), 'image');
  return name;
}

/** Registers a user and returns a client that keeps their session cookie. */
export async function signUp(
  ctx: TestApp,
  overrides: Record<string, string> = {},
  options: { confirmed?: boolean } = {}
) {
  const user = await registerUser(ctx.request, overrides, options);
  const agent = supertest.agent(ctx.app);
  const res = await agent
    .post('/api/session')
    .field('login', user.login)
    .field('password', overrides.password ?? 'secret123');
  if (res.status !== 200 || res.body === false) throw new Error(`Could not sign in ${user.login}`);
  return { user, agent };
}

export type { Agent };

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import supertest from 'supertest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { createApp } from '../app.ts';

/** Starts an in-memory MongoDB and a fresh app per test file; wipes data after each test. */
export function setupTestApp() {
  const ctx = {} as { request: ReturnType<typeof supertest>; uploadsDir: string };
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    ctx.uploadsDir = await mkdtemp(path.join(tmpdir(), 'simple-app-uploads-'));
    ctx.request = supertest(createApp({ uploadsDir: ctx.uploadsDir }));
  });

  afterEach(async () => {
    await mongoose.connection.db?.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
    await rm(ctx.uploadsDir, { recursive: true, force: true });
  });

  return ctx;
}

export async function registerUser(
  request: ReturnType<typeof supertest>,
  overrides: Record<string, string> = {}
) {
  const fields = { login: 'ann@example.com', name: 'Ann', password: 'secret123', ...overrides };
  const req = request.post('/api/new-user');
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  const res = await req;
  return res.body as { _id: string; login: string; name: string };
}

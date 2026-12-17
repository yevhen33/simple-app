import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { MongoClient } from 'mongodb';
import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { createSessionMiddleware } from './lib/auth.ts';
import { logger } from './lib/logger.ts';
import { shutdown } from './lib/shutdown.ts';
import { setupTestApp } from './test/setup.ts';

const app = setupTestApp();

describe('/health', () => {
  it('answers 200 while MongoDB is connected', async () => {
    const res = await app.request.get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('answers 503 when MongoDB is not connected', async () => {
    vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(
      mongoose.ConnectionStates.disconnected
    );
    const res = await app.request.get('/health');
    expect(res.status).toBe(503);
    expect(res.body.db).toBe('down');
  });
});

describe('request ids', () => {
  it('sends a generated id, or keeps a safe incoming one', async () => {
    const generated = await app.request.get('/health');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const kept = await app.request.get('/health').set('X-Request-Id', 'from-proxy-42');
    expect(kept.headers['x-request-id']).toBe('from-proxy-42');

    const replaced = await app.request.get('/health').set('X-Request-Id', 'bad id with spaces');
    // Replaced by a generated UUID (which may itself contain "bad" as hex, so match the shape)
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

/** A server whose /slow request takes `ms` to answer. */
async function slowServer(
  ms: number,
  onFinish: () => void = () => undefined
): Promise<{ server: Server; port: number }> {
  const slow = express();
  slow.get('/slow', (_req, res) => {
    res.on('finish', onFinish);
    setTimeout(() => res.send('done'), ms);
  });
  const server = createServer(slow);
  await new Promise<void>(resolve => server.listen(0, resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

function get(port: number, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    httpRequest({ port, path, agent: false }, res => {
      let body = '';
      res.on('data', chunk => (body += chunk));
      res.on('end', () => resolve(body));
    })
      .on('error', reject)
      .end();
  });
}

describe('graceful shutdown', () => {
  it('finishes in-flight requests, refuses new ones, then closes sockets and the database', async () => {
    const order: string[] = [];
    const { server, port } = await slowServer(300, () => order.push('request'));
    const inFlight = get(port, '/slow');
    await new Promise(resolve => setTimeout(resolve, 50));

    const done = shutdown({
      httpServer: server,
      closeSockets: async () => {
        order.push('sockets');
      },
      closeDatabase: async () => {
        order.push('database');
      },
      log: logger
    });

    await expect(get(port, '/slow')).rejects.toThrow();
    expect(await inFlight).toBe('done');
    await done;
    expect(order).toEqual(['sockets', 'request', 'database']);
  });

  it('cuts requests still open after the timeout', async () => {
    const { server, port } = await slowServer(60_000);
    const hanging = get(port, '/slow').catch((err: unknown) => err);
    await new Promise(resolve => setTimeout(resolve, 50));
    const closeDatabase = vi.fn(async () => undefined);

    await shutdown({
      httpServer: server,
      closeSockets: async () => undefined,
      closeDatabase,
      timeoutMs: 100,
      log: logger
    });

    expect(await hanging).toBeInstanceOf(Error);
    expect(closeDatabase).toHaveBeenCalled();
  });
});

describe('session store setup', () => {
  it('logs a failed TTL index build instead of leaving an unhandled rejection', async () => {
    const closed = new MongoClient('mongodb://127.0.0.1:1', { serverSelectionTimeoutMS: 50 });
    await closed.close();
    vi.spyOn(mongoose.connection, 'getClient').mockReturnValue(closed);
    const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    createSessionMiddleware({ secret: 'test', secureCookie: false });

    await vi.waitFor(() =>
      expect(logged).toHaveBeenCalledWith(expect.anything(), 'Session store setup failed')
    );
    vi.restoreAllMocks();
  });
});

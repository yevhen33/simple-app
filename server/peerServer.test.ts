import { createServer, type Server } from 'node:http';
import { connect as connectTcp, type AddressInfo } from 'node:net';
import { io as connect } from 'socket.io-client';
import supertest from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from './app.ts';
import { iceServersFor, TURN_CREDENTIAL_TTL_SECONDS } from './lib/iceServers.ts';
import { attachSocket, type ChatServer } from './socket.ts';
import { registerUser, setupTestApp, testSession } from './test/setup.ts';

const app = setupTestApp();
let httpServer: Server;
let io: ChatServer;
let base: string;
let request: ReturnType<typeof supertest>;

beforeEach(async () => {
  const session = testSession();
  httpServer = createServer();
  const wired = createApp({
    uploadsDir: app.uploadsDir,
    sessionMiddleware: session,
    authRateLimit: { limit: 10_000, windowMs: 60_000 },
    httpServer,
    ice: { stunUrls: ['stun:stun.example.com:3478'], turnUrls: [] }
  });
  httpServer.on('request', wired);
  io = attachSocket(httpServer, session);
  await new Promise<void>(resolve => httpServer.listen(0, resolve));
  base = `localhost:${(httpServer.address() as AddressInfo).port}`;
  request = supertest(wired);
});

afterEach(async () => {
  await io.close();
});

async function sessionCookie(): Promise<string> {
  await registerUser(request);
  const res = await request
    .post('/api/session')
    .field('login', 'ann@example.com')
    .field('password', 'secret123');
  const cookie = (res.headers['set-cookie'] as unknown as string[])
    .find(c => c.startsWith('sid='))
    ?.split(';')[0];
  if (!cookie) throw new Error('No session cookie');
  return cookie;
}

/** Resolves with "open", or with the HTTP status the upgrade was refused with. */
function openPeerSocket(cookie?: string): Promise<string | number> {
  return new Promise(resolve => {
    const ws = new WebSocket(`ws://${base}/peerjs/peerjs?key=peerjs&id=peer-1&token=t1`, {
      headers: cookie ? { Cookie: cookie } : {}
    });
    ws.on('open', () => {
      ws.close();
      resolve('open');
    });
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    ws.on('error', () => resolve('error'));
  });
}

describe('video signalling server', () => {
  it('hands out peer ids only to signed-in users', async () => {
    expect((await request.get('/peerjs/peerjs/id')).status).toBe(401);
    const cookie = await sessionCookie();
    const res = await request.get('/peerjs/peerjs/id').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/^[\w-]+$/);
  });

  it('refuses the websocket without a session and accepts it with one', async () => {
    expect(await openPeerSocket()).toBe(401);
    expect(await openPeerSocket('sid=s%3Aforged.signature')).toBe(401);
    expect(await openPeerSocket(await sessionCookie())).toBe('open');
  });

  it('survives an upgrade request whose URL does not parse', async () => {
    const { port } = httpServer.address() as AddressInfo;
    const socket = connectTcp(port, 'localhost');
    socket.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    socket.resume();
    // The server hangs up; an exception in the listener would fail the whole test run
    await new Promise(resolve => socket.once('close', resolve));
    expect(await openPeerSocket(await sessionCookie())).toBe('open');
  });

  it('leaves the chat websocket working next to it', async () => {
    const socket = connect(`http://${base}`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { Cookie: await sessionCookie() }
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    socket.disconnect();
  });

  it('gives signed-in users the STUN/TURN servers', async () => {
    expect((await request.get('/api/ice-servers')).status).toBe(401);
    const res = await request.get('/api/ice-servers').set('Cookie', await sessionCookie());
    expect(res.body).toEqual([{ urls: ['stun:stun.example.com:3478'] }]);
  });
});

describe('iceServersFor', () => {
  const now = Date.UTC(2026, 0, 1);

  it('derives short-lived coturn credentials from the shared secret', () => {
    const servers = iceServersFor(
      { stunUrls: [], turnUrls: ['turn:turn.example.com:3478'], turnSecret: 'secret' },
      'user-1',
      now
    );
    const expiry = now / 1000 + TURN_CREDENTIAL_TTL_SECONDS;
    expect(expiry).toBe(1767268800);
    expect(servers).toEqual([
      {
        urls: ['turn:turn.example.com:3478'],
        username: `${expiry}:user-1`,
        // printf '%s' '1767268800:user-1' | openssl dgst -sha1 -hmac secret -binary | base64
        credential: '1v0cnxNqau8/ZNDOhOc5JNL+8O0='
      }
    ]);
  });

  it('uses fixed credentials, and leaves TURN out when it has none', () => {
    const fixed = iceServersFor(
      { stunUrls: ['stun:s'], turnUrls: ['turn:t'], turnUsername: 'u', turnCredential: 'c' },
      'user-1'
    );
    expect(fixed).toEqual([
      { urls: ['stun:s'] },
      { urls: ['turn:t'], username: 'u', credential: 'c' }
    ]);
    expect(iceServersFor({ stunUrls: [], turnUrls: ['turn:t'] }, 'user-1')).toEqual([]);
  });
});

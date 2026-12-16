import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import supertest from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';
import { User } from './models/User.ts';
import { attachSocket, endSockets, SERVER_ERROR, UNAUTHORIZED, type ChatServer } from './socket.ts';
import { registerUser, setupTestApp, testSession } from './test/setup.ts';

const app = setupTestApp();
let httpServer: Server;
let io: ChatServer;
/** Wired like server/index.ts: HTTP sign-outs close the matching sockets. */
let request: ReturnType<typeof supertest>;
let url: string;
const clients: Socket[] = [];

/** Registers and logs in over HTTP; returns the session cookie for socket handshakes. */
async function signIn(login: string, name: string): Promise<{ cookie: string; userId: string }> {
  const user = await registerUser(request, { login, name });
  const res = await request
    .post('/api/get-user')
    .field('login', login)
    .field('password', 'secret123');
  const cookies = res.headers['set-cookie'] as unknown as string[];
  const cookie = cookies.find(c => c.startsWith('sid='))?.split(';')[0];
  if (!cookie) throw new Error(`No session cookie for ${login}`);
  return { cookie, userId: user._id };
}

function client(cookie?: string, transports: string[] = ['websocket']): Socket {
  const socket = connect(url, {
    transports,
    forceNew: true,
    reconnection: false,
    extraHeaders: cookie ? { Cookie: cookie } : {}
  });
  clients.push(socket);
  return socket;
}

function next<T>(
  socket: Socket,
  event: string,
  match: (data: T) => boolean = () => true
): Promise<T> {
  return new Promise(resolve => {
    const handler = (data: T) => {
      if (!match(data)) return;
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });
}

function connected(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.connected) return resolve();
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
}

function rejected(socket: Socket): Promise<Error> {
  return new Promise((resolve, reject) => {
    socket.once('connect_error', resolve);
    socket.once('connect', () => reject(new Error('handshake was accepted')));
  });
}

function disconnected(socket: Socket): Promise<string> {
  return new Promise(resolve => socket.once('disconnect', reason => resolve(reason)));
}

beforeEach(async () => {
  const session = testSession();
  const wired = createApp({
    uploadsDir: app.uploadsDir,
    sessionMiddleware: session,
    authRateLimit: { limit: 10_000, windowMs: 60_000 },
    onSessionEnded: ended => endSockets(io, ended)
  });
  request = supertest(wired);
  httpServer = createServer(wired);
  io = attachSocket(httpServer, session);
  await new Promise<void>(resolve => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(async () => {
  clients.splice(0).forEach(socket => socket.disconnect());
  // io.close() also closes the HTTP server once every socket is gone
  await io.close();
});

describe('socket handshake', () => {
  it('refuses a connection without a session', async () => {
    const error = await rejected(client());
    expect(error.message).toBe(UNAUTHORIZED);
  });

  it('refuses a forged session cookie', async () => {
    const error = await rejected(client('sid=s%3Aforged.signature'));
    expect(error.message).toBe(UNAUTHORIZED);
  });

  it('refuses the session of a deleted user', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    await User.findByIdAndDelete(ann.userId);

    const error = await rejected(client(ann.cookie));
    expect(error.message).toBe(UNAUTHORIZED);
  });

  it('refuses a session that was logged out', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    await request.post('/api/logout').set('Cookie', ann.cookie);

    const error = await rejected(client(ann.cookie));
    expect(error.message).toBe(UNAUTHORIZED);
  });
});

describe('sessions ending over HTTP', () => {
  it('logout closes the sockets of that session only', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const annElsewhere = await signIn('ann@example.com', 'Ann');
    const tab = client(ann.cookie);
    const otherDevice = client(annElsewhere.cookie);
    await Promise.all([connected(tab), connected(otherDevice)]);

    const closed = disconnected(tab);
    await request.post('/api/logout').set('Cookie', ann.cookie);

    expect(await closed).toBe('io server disconnect');
    expect(otherDevice.connected).toBe(true);
  });

  it('deleting the account closes every socket of that user', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const sockets = [client(ann.cookie), client(ann.cookie)];
    await Promise.all(sockets.map(connected));

    const closed = Promise.all(sockets.map(disconnected));
    await request.delete('/api/delete-user').set('Cookie', ann.cookie).field('_id', ann.userId);

    expect(await closed).toEqual(['io server disconnect', 'io server disconnect']);
  });
});

it('a database failure during the handshake is logged, not sent to the client', async () => {
  const ann = await signIn('ann@example.com', 'Ann');
  const failing = Promise.reject(new Error('secret mongo details'));
  failing.catch(() => undefined);
  vi.spyOn(User, 'findById').mockReturnValue(
    failing as unknown as ReturnType<typeof User.findById>
  );
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const error = await rejected(client(ann.cookie));

  expect(error.message).toBe(SERVER_ERROR);
  expect(consoleError).toHaveBeenCalled();
});

it('works over the default transport (polling, then upgrade)', async () => {
  const ann = await signIn('ann@example.com', 'Ann');
  const socket = client(ann.cookie, ['polling', 'websocket']);
  await connected(socket);

  const greeting = next<{ descr: string }>(socket, 'newUserConnect');
  socket.emit('connectUser');
  expect((await greeting).descr).toBe('Hey Ann, welcome!');
});

describe('chat socket', () => {
  it('counts each user once, even with two tabs open', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    const ann1 = client(ann.cookie);
    const ann2 = client(ann.cookie);
    const bob1 = client(bob.cookie);
    await Promise.all([connected(ann1), connected(ann2), connected(bob1)]);

    const one = next<number>(ann1, 'updateUsers', n => n === 1);
    ann1.emit('connectUser');
    await one;

    const stillOne = next<number>(ann1, 'updateUsers');
    ann2.emit('connectUser');
    expect(await stillOne).toBe(1);

    const two = next<number>(ann1, 'updateUsers', n => n === 2);
    bob1.emit('connectUser');
    await two;
  });

  it('greets the signed-in user by their stored name, whatever the client sends', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const socket = client(ann.cookie);
    await connected(socket);

    const greeting = next<{ descr: string }>(socket, 'newUserConnect');
    socket.emit('connectUser', { userId: 'someone-else', name: 'Mallory' });
    expect((await greeting).descr).toBe('Hey Ann, welcome!');
  });

  it('sends chat messages as the signed-in user, ignoring a spoofed sender', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    const annSocket = client(ann.cookie);
    const bobSocket = client(bob.cookie);
    await Promise.all([connected(annSocket), connected(bobSocket)]);

    const received = next<{ message: string; name: string; userId: string }>(
      bobSocket,
      'chat message'
    );
    annSocket.emit('chat message', { message: 'hi', name: 'Bob', userId: bob.userId });

    expect(await received).toEqual({ message: 'hi', name: 'Ann', userId: ann.userId });
  });
});

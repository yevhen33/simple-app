import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import supertest from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';
import { logger } from './lib/logger.ts';
import { ChatMessage } from './models/ChatMessage.ts';
import { User } from './models/User.ts';
import {
  attachSocket,
  endSockets,
  MAX_CHAT_MESSAGE,
  pushToUser,
  SERVER_ERROR,
  UNAUTHORIZED,
  VIDEO_ROOM,
  type ChatServer
} from './socket.ts';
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
    .post('/api/session')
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

/** Records every payload of an event, to check later what did NOT arrive. */
function collect(socket: Socket, event: string): unknown[] {
  const seen: unknown[] = [];
  socket.on(event, (data: unknown) => seen.push(data));
  return seen;
}

/** Connected and on the chat page: only those sockets get chat traffic. */
async function inChat(socket: Socket): Promise<void> {
  await connected(socket);
  const counted = new Promise<void>(resolve => socket.once('updateUsers', () => resolve()));
  socket.emit('connectUser');
  await counted;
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

  it('a password change closes the other sessions but keeps this one', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const other = await request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    const otherCookie = (other.headers['set-cookie'] as unknown as string[])
      .find(c => c.startsWith('sid='))
      ?.split(';')[0];
    if (!otherCookie) throw new Error('No second session cookie');

    const mine = client(ann.cookie);
    const theirs = client(otherCookie);
    await Promise.all([connected(mine), connected(theirs)]);
    const closed = disconnected(theirs);

    const change = await request
      .patch(`/api/users/${ann.userId}`)
      .set('Cookie', ann.cookie)
      .field('currentPassword', 'secret123')
      .field('password', 'brand-new-pass');
    expect(change.status).toBe(200);

    expect(await closed).toBe('io server disconnect');
    expect(mine.connected).toBe(true);
    expect((await rejected(client(otherCookie))).message).toBe(UNAUTHORIZED);
    await connected(client(ann.cookie));
  });

  it('refuses a session that was logged out', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    await request.delete('/api/session').set('Cookie', ann.cookie);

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
    await request.delete('/api/session').set('Cookie', ann.cookie);

    expect(await closed).toBe('io server disconnect');
    expect(otherDevice.connected).toBe(true);
  });

  it('signing in as someone else closes the sockets of the replaced session', async () => {
    const { cookie } = await signIn('ann@example.com', 'Ann');
    await registerUser(request, { login: 'bob@example.com', name: 'Bob' });
    const socket = client(cookie);
    await connected(socket);
    const closed = disconnected(socket);

    const res = await request
      .post('/api/session')
      .set('Cookie', cookie)
      .send({ login: 'bob@example.com', password: 'secret123' });

    expect(res.status).toBe(200);
    expect(await closed).toBe('io server disconnect');
  });

  it('deleting the account closes every socket of that user', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const sockets = [client(ann.cookie), client(ann.cookie)];
    await Promise.all(sockets.map(connected));

    const closed = Promise.all(sockets.map(disconnected));
    await request.delete(`/api/users/${ann.userId}`).set('Cookie', ann.cookie);

    expect(await closed).toEqual(['io server disconnect', 'io server disconnect']);
  });
});

it('a database failure during the handshake is logged, not sent to the client', async () => {
  const ann = await signIn('ann@example.com', 'Ann');
  const failing = Promise.reject(new Error('secret mongo details'));
  failing.catch(() => undefined);
  vi.spyOn(User, 'findOne').mockReturnValue(failing as unknown as ReturnType<typeof User.findOne>);
  const loggedError = vi.spyOn(logger, 'error');

  const error = await rejected(client(ann.cookie));

  expect(error.message).toBe(SERVER_ERROR);
  expect(loggedError).toHaveBeenCalled();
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
    await Promise.all([inChat(annSocket), inChat(bobSocket)]);

    const received = next<{ message: string; name: string; userId: string }>(
      bobSocket,
      'chat message'
    );
    annSocket.emit('chat message', { message: 'hi', name: 'Bob', userId: bob.userId });

    expect(await received).toEqual({
      _id: expect.any(String),
      created: expect.any(String),
      message: 'hi',
      name: 'Ann',
      userId: ann.userId
    });
  });
});

describe('chat before the email is confirmed', () => {
  it('tells the sender to confirm and sends nothing to others', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    await User.updateOne({ _id: ann.userId }, { emailVerified: false });
    const annSocket = client(ann.cookie);
    const bobSocket = client(bob.cookie);
    await Promise.all([inChat(annSocket), inChat(bobSocket)]);
    const seen: string[] = [];
    bobSocket.on('chat message', (data: { message: string }) => seen.push(data.message));

    const notice = next<{ descr: string }>(annSocket, 'newUserConnect', data =>
      /Confirm/.test(data.descr)
    );
    annSocket.emit('chat message', { message: 'hi' });

    expect((await notice).descr).toMatch(/Confirm your email/);
    // A confirmed message sent after it arrives first if the first one was broadcast
    const later = next<{ message: string }>(bobSocket, 'chat message');
    bobSocket.emit('chat message', { message: 'from bob' });
    expect((await later).message).toBe('from bob');
    expect(seen).toEqual(['from bob']);
  });
});

describe('chat limits', () => {
  async function chatPair() {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    const sender = client(ann.cookie);
    const receiver = client(bob.cookie);
    await Promise.all([inChat(sender), inChat(receiver)]);
    const seen: string[] = [];
    receiver.on('chat message', (data: { message: string }) => seen.push(data.message));
    return { sender, receiver, seen };
  }

  /** Socket events of one connection are handled in order: once the marker arrives, so did the rest. */
  async function sendMarker(sender: Socket, receiver: Socket): Promise<void> {
    const arrived = next<{ message: string }>(
      receiver,
      'chat message',
      m => m.message === 'marker'
    );
    sender.emit('chat message', { message: 'marker' });
    await arrived;
  }

  it('drops oversize, empty and non-text messages and trims the rest', async () => {
    const { sender, receiver, seen } = await chatPair();
    sender.emit('chat message', { message: 'x'.repeat(MAX_CHAT_MESSAGE + 1) });
    sender.emit('chat message', { message: '   ' });
    sender.emit('chat message', { message: 42 as unknown as string });
    sender.emit('chat message', { message: `  ${'y'.repeat(MAX_CHAT_MESSAGE)}  ` });
    await sendMarker(sender, receiver);

    expect(seen).toEqual(['y'.repeat(MAX_CHAT_MESSAGE), 'marker']);
  });

  it('cuts a burst above 5 messages and lets messages through again later', async () => {
    const { sender, receiver, seen } = await chatPair();
    for (let i = 0; i < 10; i++) sender.emit('chat message', { message: `m${i}` });
    // A full second refills the bucket, so the marker itself is never dropped
    await new Promise(resolve => setTimeout(resolve, 1100));
    await sendMarker(sender, receiver);

    expect(seen).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'marker']);
  });

  it('shares the limit between all connections of a user and tells who was cut', async () => {
    const { seen } = await chatPair();
    const { cookie } = await signIn('cid@example.com', 'Cid');
    const tabs = [client(cookie), client(cookie), client(cookie)];
    await Promise.all(tabs.map(connected));
    const notices = tabs.map(tab => collect(tab, 'newUserConnect'));

    for (const tab of tabs) {
      for (let i = 0; i < 5; i++) tab.emit('chat message', { message: 'flood' });
    }
    // Each message either reaches the others or is reported to its sender. Exact numbers
    // depend on how fast the messages arrive; a limit per connection would pass all 15
    await vi.waitFor(() => expect(seen.length + notices.flat().length).toBe(15));
    expect(seen.length).toBeGreaterThanOrEqual(5);
    expect(notices.flat().length).toBeGreaterThan(0);
    expect(notices.flat()[0]).toEqual({
      descr: 'You are writing too fast: your last message was not sent'
    });
  });
});

describe('video-call rooms', () => {
  /**
   * The server handles one socket's events in order, so once `from`'s chat message
   * reaches `to`, any broadcast caused by its earlier events would have arrived too.
   */
  async function flush(from: Socket, to: Socket): Promise<void> {
    const marker = `marker-${Math.random()}`;
    const arrived = next<{ message: string }>(to, 'chat message', m => m.message === marker);
    from.emit('chat message', { message: marker });
    await arrived;
  }

  async function connectedUsers() {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    const observer = client(ann.cookie);
    const caller = client(bob.cookie);
    await Promise.all([inChat(observer), inChat(caller)]);
    observer.emit('join-room', VIDEO_ROOM, 'observer-peer');
    return { ann, bob, observer, caller };
  }

  it("only the app's own room can be joined", async () => {
    const { ann, observer, caller } = await connectedUsers();
    const announced = collect(observer, 'user-connected');

    caller.emit('join-room', `user:${ann.userId}`, 'peer-a');
    caller.emit('join-room', 'some-other-room', 'peer-b');
    await flush(caller, observer);

    expect(announced).toEqual([]);
    expect(await io.in(`user:${ann.userId}`).fetchSockets()).toHaveLength(1);
    expect(await io.in('some-other-room').fetchSockets()).toHaveLength(0);
  });

  it('ignores malformed peer ids', async () => {
    const { observer, caller } = await connectedUsers();
    const announced = collect(observer, 'user-connected');

    caller.emit('join-room', VIDEO_ROOM, '../../etc');
    caller.emit('join-room', VIDEO_ROOM, 42);
    caller.emit('join-room', VIDEO_ROOM, 'x'.repeat(65));
    await flush(caller, observer);

    expect(announced).toEqual([]);
  });

  it('joins once per connection and hangs up only its own peer', async () => {
    const { observer, caller } = await connectedUsers();
    const announced = collect(observer, 'user-connected');
    const hungUp = collect(observer, 'user-disconnected');

    caller.emit('join-room', VIDEO_ROOM, 'peer-a');
    caller.emit('join-room', VIDEO_ROOM, 'peer-b');
    await flush(caller, observer);
    expect(announced).toEqual(['peer-a']);

    const gone = next<string>(observer, 'user-disconnected');
    caller.disconnect();
    expect(await gone).toBe('peer-a');
    expect(hungUp).toEqual(['peer-a']);
  });

  it("cannot announce or hang up someone else's peer id", async () => {
    const { bob, observer, caller } = await connectedUsers();
    const mallory = client(bob.cookie);
    await inChat(mallory);
    caller.emit('join-room', VIDEO_ROOM, 'peer-a');
    await flush(caller, observer);

    const announced = collect(observer, 'user-connected');
    const hungUp = collect(observer, 'user-disconnected');
    mallory.emit('join-room', VIDEO_ROOM, 'peer-a');
    await flush(mallory, observer);
    expect(announced).toEqual([]);

    mallory.disconnect();
    await vi.waitFor(async () => expect(await io.fetchSockets()).toHaveLength(2));
    await flush(caller, observer);
    expect(hungUp).toEqual([]);
  });

  it('frees the peer id when its owner leaves', async () => {
    const { bob, observer, caller } = await connectedUsers();
    caller.emit('join-room', VIDEO_ROOM, 'peer-a');
    await flush(caller, observer);

    const gone = next<string>(observer, 'user-disconnected');
    caller.disconnect();
    await gone;

    const again = client(bob.cookie);
    await connected(again);
    const announced = next<string>(observer, 'user-connected');
    again.emit('join-room', VIDEO_ROOM, 'peer-a');
    expect(await announced).toBe('peer-a');
  });
});

describe('chat messages are kept', () => {
  it('saves a sent message, so it is in the history afterwards', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const socket = client(ann.cookie);
    await inChat(socket);
    const received = next<{ _id: string }>(socket, 'chat message');
    socket.emit('chat message', { message: '  kept  ' });

    const { _id } = await received;
    const saved = await ChatMessage.findById(_id);
    expect(saved?.text).toBe('kept');
    expect(String(saved?.author)).toBe(ann.userId);
  });
});

describe('notifications over the socket', () => {
  const payload = {
    _id: 'n1',
    type: 'post-like' as const,
    actor: { _id: 'u2', name: 'Bob', photo: '' },
    post: 'p1',
    comment: null,
    read: false,
    created: '2026-01-01T00:00:00.000Z'
  };

  it("reach every open tab of the recipient, and nobody else's", async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    const tab1 = client(ann.cookie);
    const tab2 = client(ann.cookie);
    const other = client(bob.cookie);
    await Promise.all([connected(tab1), connected(tab2), inChat(other)]);
    const seen = collect(other, 'notification');

    const arrived = Promise.all([next(tab1, 'notification'), next(tab2, 'notification')]);
    pushToUser(io, ann.userId, payload);

    expect(await arrived).toEqual([payload, payload]);
    await vi.waitFor(async () => expect(await io.fetchSockets()).toHaveLength(3));
    expect(seen).toEqual([]);
  });

  it('a socket kept only for notifications gets no chat traffic', async () => {
    const ann = await signIn('ann@example.com', 'Ann');
    const bob = await signIn('bob@example.com', 'Bob');
    const pageSocket = client(ann.cookie);
    const chatSocket = client(bob.cookie);
    await connected(pageSocket);
    const chatter = collect(pageSocket, 'chat message');
    const counts = collect(pageSocket, 'updateUsers');
    await inChat(chatSocket);

    const own = next(chatSocket, 'chat message');
    chatSocket.emit('chat message', { message: 'hi' });
    await own;

    expect(chatter).toEqual([]);
    expect(counts).toEqual([]);
  });
});

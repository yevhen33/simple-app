import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { attachSocket } from './socket.ts';

type IoServer = ReturnType<typeof attachSocket>;

let httpServer: Server;
let io: IoServer;
let url: string;
const clients: Socket[] = [];

function client(): Socket {
  const socket = connect(url, { transports: ['websocket'], forceNew: true });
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
  return socket.connected
    ? Promise.resolve()
    : new Promise(resolve => socket.once('connect', () => resolve()));
}

beforeEach(async () => {
  httpServer = createServer();
  io = attachSocket(httpServer);
  await new Promise<void>(resolve => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(async () => {
  clients.splice(0).forEach(socket => socket.disconnect());
  // io.close() also closes the HTTP server once every socket is gone
  await io.close();
});

describe('chat socket', () => {
  it('counts each user once, even with two tabs open', async () => {
    const ann1 = client();
    const ann2 = client();
    const bob = client();

    const one = next<number>(ann1, 'updateUsers', n => n === 1);
    ann1.emit('connectUser', { userId: 'ann', name: 'Ann' });
    await one;

    const stillOne = next<number>(ann1, 'updateUsers');
    ann2.emit('connectUser', { userId: 'ann', name: 'Ann' });
    expect(await stillOne).toBe(1);

    const two = next<number>(ann1, 'updateUsers', n => n === 2);
    bob.emit('connectUser', { userId: 'bob', name: 'Bob' });
    await two;
  });

  it('broadcasts chat messages to everyone', async () => {
    const ann = client();
    const bob = client();
    const received = next<{ message: string; name: string }>(bob, 'chat message');

    await Promise.all([connected(ann), connected(bob)]);
    ann.emit('chat message', { message: 'hi', name: 'Ann', userId: 'ann' });

    expect(await received).toEqual({ message: 'hi', name: 'Ann', userId: 'ann' });
  });
});

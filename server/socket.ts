import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { RequestHandler } from 'express';
import type { SessionData } from 'express-session';
import { Server } from 'socket.io';
import { sessionVersionFilter, type SessionEnded } from './lib/auth.ts';
import { logger } from './lib/logger.ts';
import type { NotificationPayload } from './lib/notifications.ts';
import type { TokenBucketOptions } from './lib/tokenBucket.ts';
import { createUserBuckets } from './lib/userBuckets.ts';
import { ChatMessage } from './models/ChatMessage.ts';
import { User } from './models/User.ts';

interface ChatUser {
  userId: string;
  name: string;
}

/** A chat message as clients see it, live and in the history. */
export interface ChatMessagePayload extends ChatUser {
  _id: string;
  message: string;
  created: string;
}

export interface ServerToClientEvents {
  updateUsers: (count: number) => void;
  newUserConnect: (data: { descr: string }) => void;
  'chat message': (data: ChatMessagePayload) => void;
  'user-connected': (peerId: string) => void;
  'user-disconnected': (peerId: string) => void;
  notification: (data: NotificationPayload) => void;
}

export interface ClientToServerEvents {
  /** Joins the online list; who joins comes from the session, not from the client. */
  connectUser: () => void;
  'chat message': (data: { message: string }) => void;
  'join-room': (roomId: string, peerId: string) => void;
}

type InterServerEvents = Record<string, never>;

/** Set during the handshake from the session, so every handler knows who is talking. */
interface SocketData {
  user: ChatUser;
  sessionId: string;
  /** Read when the socket connects; the chat page reconnects after confirming. */
  emailVerified: boolean;
}

export type ChatServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export const UNAUTHORIZED = 'unauthorized';
export const SERVER_ERROR = 'server_error';

type SessionRequest = IncomingMessage & {
  session?: Partial<SessionData>;
  sessionID?: string;
  /** engine.io's parsed query; "sid" is set on every request after the handshake. */
  _query?: Record<string, string | undefined>;
};

/** Longer chat messages are dropped rather than broadcast to everyone. */
export const MAX_CHAT_MESSAGE = 1000;
/** Per user, over all their connections: a burst of 5, then 5 messages a second. */
const DEFAULT_CHAT_RATE: TokenBucketOptions = { capacity: 5, refillPerSecond: 5 };
/** Chat messages are at most a few KB; socket.io's 1 MB default only helps floods. */
const MAX_PACKET_BYTES = 16 * 1024;

export interface SocketOptions {
  chatRate?: TokenBucketOptions;
}

/** The one video-call room the client uses; any other name could reach internal rooms. */
export const VIDEO_ROOM = '0909';
/** PeerJS ids are generated as UUIDs; anything else is not a peer this app created. */
const PEER_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Sockets that opened the chat page. Every signed-in page also keeps a socket for
 * notifications; chat traffic is not sent to those.
 */
const CHAT_ROOM = 'chat';
const sessionRoom = (sessionId: string) => `session:${sessionId}`;
const userRoom = (userId: string) => `user:${userId}`;

/** A new notification, to every open tab of its recipient. */
export function pushToUser(io: ChatServer, userId: string, data: NotificationPayload): void {
  io.to(userRoom(userId)).emit('notification', data);
}

/** Disconnects the sockets of sessions that ended over HTTP (logout, account deletion, password change). */
export function endSockets(io: ChatServer, ended: SessionEnded): void {
  if ('sessionId' in ended) {
    io.in(sessionRoom(ended.sessionId)).disconnectSockets(true);
    return;
  }
  const sockets = io.in(userRoom(ended.userId));
  // except() returns a new operator rather than changing this one
  const targets = ended.exceptSessionId
    ? sockets.except(sessionRoom(ended.exceptSessionId))
    : sockets;
  targets.disconnectSockets(true);
}

type EngineMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void
) => void;

export function attachSocket(
  httpServer: HttpServer,
  sessionMiddleware: RequestHandler,
  { chatRate = DEFAULT_CHAT_RATE }: SocketOptions = {}
): ChatServer {
  const io: ChatServer = new Server(httpServer, { maxHttpBufferSize: MAX_PACKET_BYTES });
  const loadSession = sessionMiddleware as unknown as EngineMiddleware;
  // Express middleware runs on the raw handshake request, so the API's cookie session applies here too.
  // Later polling requests already belong to an accepted connection: skip the session store for them.
  io.engine.use((req: SessionRequest, res: ServerResponse, next: (err?: unknown) => void) => {
    if (req._query?.sid === undefined) loadSession(req, res, next);
    else next();
  });

  io.use((socket, next) => {
    const request = socket.request as SessionRequest;
    const userId = request.session?.userId;
    const sessionId = request.sessionID;
    if (!userId || !sessionId) {
      next(new Error(UNAUTHORIZED));
      return;
    }
    const version = sessionVersionFilter(request.session?.sessionVersion);
    User.findOne({ _id: userId, sessionVersion: version }, { name: 1, emailVerified: 1 })
      .then(user => {
        if (!user) {
          next(new Error(UNAUTHORIZED));
          return;
        }
        socket.data.user = { userId, name: user.name };
        socket.data.sessionId = sessionId;
        socket.data.emailVerified = user.emailVerified;
        next();
      })
      .catch((err: unknown) => {
        // The client only learns that it may retry; details stay in the server log
        logger.error({ err }, 'Socket authentication failed');
        next(new Error(SERVER_ERROR));
      });
  });

  // userId -> number of open connections, so a second tab doesn't double-count a user
  const online = new Map<string, number>();
  // peerId -> socket id that announced it, so nobody can announce or hang up someone else's video
  const peerOwners = new Map<string, string>();
  const chatLimits = createUserBuckets(chatRate);
  const emitCount = () => io.to(CHAT_ROOM).emit('updateUsers', online.size);

  io.on('connection', socket => {
    const chatUser = socket.data.user;
    let joined = false;
    void socket.join([sessionRoom(socket.data.sessionId), userRoom(chatUser.userId)]);

    socket.on('connectUser', () => {
      if (joined) return;
      joined = true;
      void socket.join(CHAT_ROOM);
      const connections = online.get(chatUser.userId) ?? 0;
      online.set(chatUser.userId, connections + 1);
      emitCount();
      if (connections === 0) {
        socket.emit('newUserConnect', { descr: `Hey ${chatUser.name}, welcome!` });
        socket.broadcast
          .to(CHAT_ROOM)
          .emit('newUserConnect', { descr: `${chatUser.name}, connected!` });
      }
    });

    const chatAllowed = chatLimits.connect(chatUser.userId);
    socket.on('disconnect', () => chatLimits.disconnect(chatUser.userId));
    let sending: Promise<void> = Promise.resolve();
    socket.on('chat message', data => {
      // Only the text comes from the client; the sender is the signed-in user
      const raw: unknown = data?.message;
      if (typeof raw !== 'string') return;
      const message = raw.trim();
      if (message === '' || message.length > MAX_CHAT_MESSAGE) return;
      if (!socket.data.emailVerified) {
        socket.emit('newUserConnect', { descr: 'Confirm your email to write in the chat' });
        return;
      }
      // Over the limit the message is dropped: one client must not flood everyone's chat
      if (!chatAllowed()) {
        socket.emit('newUserConnect', {
          descr: 'You are writing too fast: your last message was not sent'
        });
        return;
      }
      // Saved first, so a message everyone saw is also in the history; one sender's
      // messages are saved one after another so they arrive in the order they were sent
      sending = sending.then(async () => {
        try {
          const saved = await ChatMessage.create({ author: chatUser.userId, text: message });
          io.to(CHAT_ROOM).emit('chat message', {
            _id: saved._id.toString(),
            message,
            created: saved.created.toISOString(),
            ...chatUser
          });
        } catch (err) {
          logger.error({ err }, 'Saving a chat message failed');
          socket.emit('newUserConnect', { descr: 'Your message was not sent, please try again' });
        }
      });
    });

    let videoPeer: string | undefined;

    socket.on('join-room', (roomId, peerId) => {
      if (videoPeer !== undefined) return; // one call per connection
      if (roomId !== VIDEO_ROOM) return;
      if (typeof peerId !== 'string' || !PEER_ID.test(peerId)) return;
      if (peerOwners.has(peerId)) return;

      videoPeer = peerId;
      peerOwners.set(peerId, socket.id);
      void socket.join(VIDEO_ROOM);
      socket.broadcast.to(VIDEO_ROOM).emit('user-connected', peerId);
    });

    socket.on('disconnect', () => {
      if (videoPeer === undefined) return;
      peerOwners.delete(videoPeer);
      socket.broadcast.to(VIDEO_ROOM).emit('user-disconnected', videoPeer);
    });

    socket.on('disconnect', () => {
      if (!joined) return;
      const connections = (online.get(chatUser.userId) ?? 1) - 1;
      if (connections > 0) {
        online.set(chatUser.userId, connections);
      } else {
        online.delete(chatUser.userId);
        socket.broadcast
          .to(CHAT_ROOM)
          .emit('newUserConnect', { descr: `${chatUser.name}, Disconnected!` });
      }
      emitCount();
    });
  });

  return io;
}

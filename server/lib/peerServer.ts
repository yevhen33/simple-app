import { ServerResponse, type IncomingMessage, type Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Express, RequestHandler } from 'express';
import { ExpressPeerServer } from 'peer';
import { WebSocketServer } from 'ws';
import { isSessionCurrent, requireAuth } from './auth.ts';
import { logger } from './logger.ts';

export const PEER_PATH = '/peerjs';

type SessionRequest = IncomingMessage & {
  session?: { userId?: string; sessionVersion?: number };
};

/** Loads the cookie session onto a raw upgrade request, as Express would for a normal one. */
function loadSession(sessionMiddleware: RequestHandler, req: SessionRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    const run = sessionMiddleware as unknown as (
      req: IncomingMessage,
      res: ServerResponse,
      next: (err?: unknown) => void
    ) => void;
    run(req, new ServerResponse(req), err => (err ? reject(err) : resolve()));
  });
}

async function isSignedIn(
  sessionMiddleware: RequestHandler,
  req: SessionRequest
): Promise<boolean> {
  await loadSession(sessionMiddleware, req);
  const userId = req.session?.userId;
  return Boolean(userId) && (await isSessionCurrent(userId as string, req.session?.sessionVersion));
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

/**
 * Our own PeerJS signalling server at /peerjs, for signed-in users only, instead of
 * the public PeerJS cloud (no uptime promise, and it sees who calls whom).
 */
export function mountPeerServer(
  app: Express,
  httpServer: HttpServer,
  sessionMiddleware: RequestHandler
): void {
  const peerServer = ExpressPeerServer(httpServer, {
    path: '/',
    allow_discovery: false,
    // ws' own "server" mode answers 400 to upgrades for any other path, which would
    // break socket.io; this server only takes the upgrades meant for it
    createWebSocketServer: ({ path }) => {
      const wss = new WebSocketServer({ noServer: true });
      httpServer.on('upgrade', (req: SessionRequest, socket: Duplex, head: Buffer) => {
        // URL.parse, not new URL: anyone can send a URL that doesn't parse, and an exception
        // in this listener would end the process. Upgrades nobody takes are closed by socket.io
        if (URL.parse(req.url ?? '', 'http://localhost')?.pathname !== path) return;
        isSignedIn(sessionMiddleware, req)
          .then(signedIn => {
            if (!signedIn) {
              refuse(socket, '401 Unauthorized');
              return;
            }
            wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
          })
          .catch((err: unknown) => {
            logger.error({ err }, 'Video signalling authentication failed');
            refuse(socket, '500 Internal Server Error');
          });
      });
      return wss;
    }
  });
  peerServer.on('error', err => logger.error({ err }, 'Video signalling error'));
  app.use(PEER_PATH, sessionMiddleware, requireAuth, peerServer);
}

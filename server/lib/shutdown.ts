import type { Server as HttpServer } from 'node:http';
import type { Logger } from 'pino';

export interface ShutdownOptions {
  httpServer: HttpServer;
  /** Closes the websocket server (its own sockets); called before waiting for HTTP. */
  closeSockets: () => Promise<void>;
  closeDatabase: () => Promise<void>;
  /** Stops background jobs such as the upload cleanup. */
  stopJobs?: () => void;
  /** After this, connections still open are cut. */
  timeoutMs?: number;
  log: Logger;
}

/**
 * Stops accepting connections, lets in-flight requests finish (up to `timeoutMs`),
 * closes the websockets and the database, in that order.
 */
export async function shutdown({
  httpServer,
  closeSockets,
  closeDatabase,
  stopJobs,
  timeoutMs = 10_000,
  log
}: ShutdownOptions): Promise<void> {
  stopJobs?.();
  const httpClosed = new Promise<void>((resolve, reject) =>
    httpServer.close((err?: Error) => {
      // socket.io may already have closed the server it is attached to
      if (err && (err as NodeJS.ErrnoException).code !== 'ERR_SERVER_NOT_RUNNING') reject(err);
      else resolve();
    })
  );
  // Keep-alive connections with no request in flight would hold close() open
  httpServer.closeIdleConnections();
  await closeSockets();

  const timer = setTimeout(() => {
    log.warn('Requests still open after %d ms: closing them', timeoutMs);
    httpServer.closeAllConnections();
  }, timeoutMs);
  timer.unref();
  try {
    await httpClosed;
  } finally {
    clearTimeout(timer);
  }
  await closeDatabase();
}

/** Runs `shutdown` once on SIGTERM or SIGINT, then exits. */
export function handleShutdownSignals(options: ShutdownOptions): void {
  let started = false;
  const onSignal = (signal: NodeJS.Signals): void => {
    if (started) return;
    started = true;
    options.log.info('%s received: shutting down', signal);
    shutdown(options)
      .then(() => {
        options.log.info('Shut down cleanly');
        process.exit(0);
      })
      .catch((err: unknown) => {
        options.log.error({ err }, 'Shutdown failed');
        process.exit(1);
      });
  };
  process.once('SIGTERM', onSignal);
  process.once('SIGINT', onSignal);
}

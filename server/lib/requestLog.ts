import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';

/** Paths that end in an emailed token; Express matches routes case-insensitively. */
const TOKEN_PATH = /(\/(?:password-resets|email-confirmations)\/)[^/?#]+/gi;

/**
 * An emailed token stays valid when the request with it is refused (a short password,
 * a rate limit), so whoever reads the logs could use it. The database keeps only a hash.
 */
export function redactTokens(url: string): string {
  return url.replace(TOKEN_PATH, '$1[redacted]');
}

/** One log line per request, with an id that is also sent back as X-Request-Id. */
export function requestLog(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    // Reuse a proxy's id so one request can be followed across services
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id =
        typeof incoming === 'string' && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    serializers: {
      req: (req: { url: string }) => {
        req.url = redactTokens(req.url);
        return req;
      }
    },
    // Health probes every few seconds would drown everything else
    autoLogging: { ignore: req => req.url === '/health' }
  });
}

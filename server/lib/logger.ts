import { pino, type Logger } from 'pino';

function level(): string {
  if (process.env.LOG_LEVEL) return process.env.LOG_LEVEL;
  // Tests assert on behaviour, not on log lines
  return process.env.VITEST ? 'silent' : 'info';
}

const readable = process.env.NODE_ENV !== 'production' && !process.env.VITEST;

/** JSON lines in production (for a log collector); readable lines in development. */
export const logger: Logger = pino({
  level: level(),
  redact: ['req.headers.cookie', 'res.headers["set-cookie"]'],
  ...(readable ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {})
});

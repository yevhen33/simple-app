import path from 'node:path';
import { parseAdminEmails } from './lib/moderation.ts';
import type { IceConfig } from './lib/iceServers.ts';

const rootDir = path.resolve(import.meta.dirname, '..');
const isProduction = process.env.NODE_ENV === 'production';

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret) return secret;
  if (isProduction) throw new Error('SESSION_SECRET must be set in production');
  // console, not the logger: config is read before anything else is set up
  console.warn('SESSION_SECRET is not set: using a public development secret');
  return 'dev-only-session-secret';
}

/** Secure cookies are only sent over HTTPS; SECURE_COOKIE=false allows `npm start` on plain http. */
function secureCookie(): boolean {
  const raw = process.env.SECURE_COOKIE;
  if (raw === undefined || raw === '') return isProduction;
  if (raw !== 'true' && raw !== 'false') throw new Error('SECURE_COOKIE must be "true" or "false"');
  return raw === 'true';
}

/** TRUST_PROXY is the number of reverse proxies in front of the app; unset means none. */
function trustProxy(): number | undefined {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw === '') return undefined;
  const hops = Number(raw);
  if (!Number.isInteger(hops) || hops < 0) throw new Error('TRUST_PROXY must be a whole number');
  return hops;
}

function list(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

/** STUN/TURN for video calls; without TURN, calls fail behind symmetric NAT. */
function ice(): IceConfig {
  const stun = process.env.STUN_URLS;
  return {
    // A public STUN server unless STUN_URLS is set (an empty value turns STUN off)
    stunUrls: stun === undefined ? ['stun:stun.l.google.com:19302'] : list(stun),
    turnUrls: list(process.env.TURN_URLS),
    turnSecret: process.env.TURN_SECRET || undefined,
    turnUsername: process.env.TURN_USERNAME || undefined,
    turnCredential: process.env.TURN_CREDENTIAL || undefined
  };
}

const port = Number(process.env.PORT ?? 5000);

/** Where users open the app; links in emails point here. */
function publicUrl(): string {
  const url = process.env.PUBLIC_URL;
  if (url) return url.replace(/\/+$/, '');
  // Emails sent for real must not link to localhost
  if (isProduction && process.env.SMTP_URL) {
    throw new Error('PUBLIC_URL must be set when SMTP_URL is set in production');
  }
  return `http://localhost:${port}`;
}

/** Logins, sign-ups and anonymous uploads allowed per IP in 15 minutes (each counted apart). */
function authRateLimit(): number {
  const raw = process.env.AUTH_RATE_LIMIT;
  if (!raw) return 20;
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('AUTH_RATE_LIMIT must be a whole number above 0');
  }
  return limit;
}

export const config = {
  port,
  authRateLimit: authRateLimit(),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/myapp',
  // Kept outside the image (a volume) in Docker; a temporary folder in the e2e tests
  uploadsDir: process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR)
    : path.join(rootDir, 'uploads'),
  clientDir: path.join(rootDir, 'dist'),
  isProduction,
  sessionSecret: sessionSecret(),
  secureCookie: secureCookie(),
  trustProxy: trustProxy(),
  ice: ice(),
  publicUrl: publicUrl(),
  adminEmails: parseAdminEmails(process.env.ADMIN_EMAILS),
  mail: {
    smtpUrl: process.env.SMTP_URL || undefined,
    from: process.env.MAIL_FROM || 'Simple App <no-reply@localhost>',
    outboxFile: process.env.MAIL_OUTBOX_FILE || undefined
  }
};

import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Where the e2e server writes its emails (no SMTP in the tests). */
export const OUTBOX_FILE = path.join(
  import.meta.dirname,
  '..',
  'node_modules',
  '.tmp',
  'e2e-outbox.jsonl'
);

interface Email {
  to: string;
  subject: string;
  text: string;
}

/** The newest link of the form `#<route>:<token>` emailed to `to`, or null if none yet. */
export async function lastEmailedLink(to: string, route: string): Promise<string | null> {
  const lines = (await readFile(OUTBOX_FILE, 'utf8')).split('\n').filter(Boolean);
  const emails = lines.map(line => JSON.parse(line) as Email).filter(email => email.to === to);
  for (const email of emails.reverse()) {
    const match = new RegExp(`#${route}:[\\w-]+`).exec(email.text);
    if (match) return match[0];
  }
  return null;
}

/** Listed in ADMIN_EMAILS by the e2e server. */
export const MODERATOR_LOGIN = 'moderator@example.com';

import { appendFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { logger } from './logger.ts';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

export interface MailConfig {
  /** e.g. smtps://user:password@smtp.example.com:465; unset means "write emails to the log". */
  smtpUrl?: string;
  from: string;
  /** Without SMTP: also append each email as a JSON line here (local testing, e2e). */
  outboxFile?: string;
}

/**
 * Sends through SMTP when it is configured. Without it (development, a demo) the
 * email goes to the server log, so links such as a password reset can still be used.
 */
export function createMailer({ smtpUrl, from, outboxFile }: MailConfig): Mailer {
  if (!smtpUrl) {
    return {
      send: async email => {
        logger.info({ email }, 'Email not sent: SMTP_URL is not set');
        if (outboxFile) await appendFile(outboxFile, `${JSON.stringify(email)}\n`);
      }
    };
  }
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    send: async ({ to, subject, text }) => {
      await transport.sendMail({ from, to, subject, text });
    }
  };
}

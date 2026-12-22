import express from 'express';
import { pino } from 'pino';
import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { redactTokens, requestLog } from './lib/requestLog.ts';

describe('request log', () => {
  it.each(['/api/password-resets/', '/api/email-confirmations/', '/API/Password-Resets/'])(
    'never contains the token of %s<token>',
    async prefix => {
      const lines: string[] = [];
      const app = express();
      app.use(requestLog(pino({}, { write: line => lines.push(line) })));
      app.post('/api/:kind/:token', (_req, res) => res.status(400).end());

      await supertest(app).post(`${prefix}s3cret-token?x=1`);

      expect(lines).toHaveLength(1);
      expect(lines[0]).not.toContain('s3cret-token');
      expect(lines[0]).toContain(`${prefix}[redacted]?x=1`);
    }
  );

  it('leaves other paths alone', () => {
    expect(redactTokens('/api/password-resets')).toBe('/api/password-resets');
    expect(redactTokens('/api/posts/65a1?page=2')).toBe('/api/posts/65a1?page=2');
  });
});

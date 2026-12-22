import { describe, expect, it, vi } from 'vitest';
import { logger } from './lib/logger.ts';
import { clientErrorStatus } from './lib/requests.ts';
import { setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

describe('malformed requests', () => {
  it('answers 4xx and keeps them out of the error log', async () => {
    const error = vi.spyOn(logger, 'error');
    const { agent } = await signUp(app);

    const invalid = await app.request
      .post('/api/session')
      .set('Content-Type', 'application/json')
      .send('{"login": oops');
    expect(invalid.status).toBe(400);
    expect(invalid.body).toEqual({ error: 'Bad Request' });

    const large = await app.request.post('/api/session').send({ login: 'x'.repeat(200_000) });
    expect(large.status).toBe(413);
    expect(large.body).toEqual({ error: 'Payload Too Large' });

    expect((await agent.get('/api/posts/%E0%A4%A')).status).toBe(400);
    expect(error).not.toHaveBeenCalled();
  });

  it('leaves every other error a 500', () => {
    expect(clientErrorStatus(new Error('bug'))).toBeUndefined();
    expect(clientErrorStatus(Object.assign(new Error('x'), { status: 503 }))).toBeUndefined();
    expect(clientErrorStatus({ status: 400 })).toBeUndefined();
  });
});

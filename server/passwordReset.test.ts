import { describe, expect, it, vi } from 'vitest';
import { RESET_TOKEN_TTL_MS } from './routes/passwordResets.ts';
import { hashToken } from './lib/tokens.ts';
import { User } from './models/User.ts';
import { setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();
const LOGIN = 'ann@example.com';

const requestReset = (login = LOGIN) => app.request.post('/api/password-resets').send({ login });

/** The token from the last emailed link. */
async function emailedToken(): Promise<string> {
  const resets = () => app.outbox.filter(email => email.subject === 'Reset your password');
  await vi.waitFor(() => expect(resets()).toHaveLength(1));
  const match = /#reset:([\w-]+)/.exec(resets()[0]?.text ?? '');
  if (!match?.[1]) throw new Error('No reset link in the email');
  return match[1];
}

const reset = (token: string, password = 'brand-new-pass') =>
  app.request.post(`/api/password-resets/${token}`).send({ password });

const login = (password: string) =>
  app.request.post('/api/session').send({ login: LOGIN, password });

describe('password reset', () => {
  it('emails a link to the public URL and sets a new password once', async () => {
    await signUp(app);
    expect((await requestReset('ANN@example.com')).status).toBe(202);

    const token = await emailedToken();
    const email = app.outbox.find(sent => sent.subject === 'Reset your password');
    expect(email?.to).toBe(LOGIN);
    expect(email?.text).toContain(`https://app.example/#reset:${token}`);

    expect((await reset(token)).status).toBe(204);
    expect((await login('brand-new-pass')).status).toBe(200);
    expect((await login('secret123')).status).toBe(401);
    expect((await reset(token, 'another-pass')).status).toBe(400);
  });

  it('answers the same for an unknown login and sends nothing', async () => {
    const res = await requestReset('nobody@example.com');
    expect(res.status).toBe(202);
    expect(res.body).toEqual((await requestReset()).body);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(app.outbox).toHaveLength(0);
  });

  it('stores only a hash of the token', async () => {
    await signUp(app);
    await requestReset();
    const token = await emailedToken();
    const stored = await User.findOne({ login: LOGIN }).select('+resetTokenHash');
    expect(stored?.resetTokenHash).toBe(hashToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('refuses an expired link', async () => {
    await signUp(app);
    await requestReset();
    const token = await emailedToken();
    await User.updateOne(
      { login: LOGIN },
      { resetTokenExpires: new Date(Date.now() - RESET_TOKEN_TTL_MS) }
    );
    expect((await reset(token)).status).toBe(400);
    expect((await login('secret123')).status).toBe(200);
  });

  it('a newer request replaces the older link', async () => {
    await signUp(app);
    await requestReset();
    const first = await emailedToken();
    app.outbox.length = 0;
    await requestReset();
    const second = await emailedToken();
    expect((await reset(first)).status).toBe(400);
    expect((await reset(second)).status).toBe(204);
  });

  it('applies the password rules', async () => {
    await signUp(app);
    await requestReset();
    expect((await reset(await emailedToken(), 'short')).status).toBe(400);
  });

  it('signs out every session of the account', async () => {
    const { agent } = await signUp(app);
    await requestReset();
    await reset(await emailedToken());
    expect((await agent.get('/api/me')).status).toBe(401);
  });

  it('never returns the reset fields', async () => {
    const { agent } = await signUp(app);
    await requestReset();
    await emailedToken();
    const me = await agent.get('/api/me');
    expect(me.body).not.toHaveProperty('resetTokenHash');
    expect(me.body).not.toHaveProperty('resetTokenExpires');
  });
});

describe('password reset of an unconfirmed account', () => {
  it('confirms the address: the link proves the mailbox is theirs', async () => {
    await signUp(app, {}, { confirmed: false });
    await requestReset();
    expect((await reset(await emailedToken())).status).toBe(204);

    const user = await User.findOne({ login: LOGIN }).select('+emailTokenHash');
    expect(user?.emailVerified).toBe(true);
    expect(user?.emailTokenHash).toBeUndefined();
  });
});

import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { EMAIL_TOKEN_TTL_MS } from './lib/emailConfirmation.ts';
import { hashToken } from './lib/tokens.ts';
import { verifyExistingEmails } from './migrations/verifyExistingEmails.ts';
import { User } from './models/User.ts';
import { placeUpload, setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();
const SUBJECT = 'Confirm your email';

/** The tokens from every confirmation email sent so far, oldest first. */
async function confirmationTokens(count = 1): Promise<string[]> {
  const sent = () => app.outbox.filter(email => email.subject === SUBJECT);
  await vi.waitFor(() => expect(sent()).toHaveLength(count));
  return sent().map(email => {
    const token = /#confirm:([\w-]+)/.exec(email.text)?.[1];
    if (!token) throw new Error('No confirmation link in the email');
    return token;
  });
}

const confirm = (token: string) => app.request.post(`/api/email-confirmations/${token}`);

describe('email confirmation', () => {
  it('emails a link on sign-up; the link confirms the address once', async () => {
    const { agent } = await signUp(app, {}, { confirmed: false });
    const [token = ''] = await confirmationTokens();
    expect(app.outbox[0]).toMatchObject({ to: 'ann@example.com' });
    expect(app.outbox[0]?.text).toContain(`https://app.example/#confirm:${token}`);
    expect((await agent.get('/api/me')).body.emailVerified).toBe(false);

    expect((await confirm(token)).status).toBe(204);
    expect((await agent.get('/api/me')).body.emailVerified).toBe(true);
    expect((await confirm(token)).status).toBe(400);
  });

  it('stores only a hash, and never returns the token fields', async () => {
    const { agent } = await signUp(app, {}, { confirmed: false });
    const [token = ''] = await confirmationTokens();
    const stored = await User.findOne({}).select('+emailTokenHash');
    expect(stored?.emailTokenHash).toBe(hashToken(token));
    const me = (await agent.get('/api/me')).body;
    expect(me).not.toHaveProperty('emailTokenHash');
    expect(me).not.toHaveProperty('emailTokenExpires');
  });

  it('refuses an expired link', async () => {
    await signUp(app, {}, { confirmed: false });
    const [token = ''] = await confirmationTokens();
    await User.updateOne({}, { emailTokenExpires: new Date(Date.now() - EMAIL_TOKEN_TTL_MS) });
    expect((await confirm(token)).status).toBe(400);
  });

  it('sends the link again, which replaces the old one', async () => {
    const { agent } = await signUp(app, {}, { confirmed: false });
    // As if the cooldown after the sign-up email had passed
    await User.updateOne({}, { $unset: { confirmEmailLog: 1 } });
    expect((await agent.post('/api/email-confirmations')).status).toBe(202);
    const [first = '', second = ''] = await confirmationTokens(2);
    expect((await confirm(first)).status).toBe(400);
    expect((await confirm(second)).status).toBe(204);
    expect((await agent.post('/api/email-confirmations')).status).toBe(409);
  });

  it('does not send again within 5 minutes of the last email', async () => {
    const { agent } = await signUp(app, {}, { confirmed: false });
    await confirmationTokens();

    const res = await agent.post('/api/email-confirmations');

    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/try again in a few minutes/);
    expect(app.outbox).toHaveLength(1);
  });

  it('resending needs a session', async () => {
    expect((await app.request.post('/api/email-confirmations')).status).toBe(401);
  });

  it('refuses posts and comments until confirmed, but allows reading', async () => {
    const { agent } = await signUp(app, {}, { confirmed: false });
    const image = await placeUpload(app, 'user-unconfirmed.png');
    const post = await agent.post('/api/posts').send({ imageSrc: image });
    expect(post.status).toBe(403);
    expect(post.body.error).toBe('Email not confirmed');
    expect((await agent.get('/api/posts')).status).toBe(200);

    const { agent: bob } = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
    const bobPost = await bob.post('/api/posts').send({ imageSrc: image });
    expect(bobPost.status).toBe(201);
    const comment = await agent
      .post(`/api/posts/${bobPost.body._id}/comments`)
      .send({ content: 'hello' });
    expect(comment.status).toBe(403);
  });
});

describe('verifyExistingEmails migration', () => {
  it('confirms accounts made before confirmation existed, and only those', async () => {
    const { insertedId: old } = await User.collection.insertOne({
      login: 'old@example.com',
      name: 'Old',
      password: 'x'
    });
    await signUp(app, {}, { confirmed: false });

    await verifyExistingEmails(pino({ level: 'silent' }));

    expect((await User.collection.findOne({ _id: old }))?.emailVerified).toBe(true);
    expect((await User.findOne({ login: 'ann@example.com' }))?.emailVerified).toBe(false);
  });
});

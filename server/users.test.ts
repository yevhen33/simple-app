import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from './models/User.ts';
import { PASSWORD_GUESS_LIMIT } from './routes/users.ts';
import { placeUpload, registerUser, setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

describe('users API', () => {
  it('registers a user with a hashed password that is never returned', async () => {
    const user = await registerUser(app.request);

    expect(user).toMatchObject({ login: 'ann@example.com', name: 'Ann' });
    expect(user).not.toHaveProperty('password');

    const stored = await User.findById(user._id).select('+password');
    expect(stored?.password).toMatch(/^\$2[aby]\$/);
    expect(stored?.password).not.toBe('secret123');
  });

  it('rejects a second user with the same login (case-insensitive)', async () => {
    await registerUser(app.request);
    const res = await app.request
      .post('/api/users')
      .field('login', 'ANN@example.com')
      .field('name', 'Other')
      .field('password', 'secret123');

    expect(res.status).toBe(409);
  });

  it('requires name and password on registration', async () => {
    const res = await app.request.post('/api/users').field('login', 'x@example.com');
    expect(res.status).toBe(400);
  });

  it('logs in with the right password only', async () => {
    await registerUser(app.request);

    const ok = await app.request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(ok.body).toMatchObject({ name: 'Ann' });
    expect(ok.body).not.toHaveProperty('password');

    const wrong = await app.request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'nope-nope');
    expect(wrong.status).toBe(401);
  });

  it('lists only public profiles: no logins (emails), passwords or personal data', async () => {
    await registerUser(app.request, {
      login: 'bob@example.com',
      name: 'Bob',
      photo: await placeUpload(app, 'user-bob.png'),
      gender: 'male',
      date: '1990-01-01'
    });
    const { agent } = await signUp(app);
    const res = await agent.get('/api/users');

    // Your own profile is not in the list
    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0]).sort()).toEqual(['_id', 'name', 'photo']);
  });

  it('returns the full profile only to its owner', async () => {
    const ann = await signUp(app, { gender: 'female' });
    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });

    const own = await ann.agent.get(`/api/users/${ann.user._id}`);
    expect(own.body).toMatchObject({ login: 'ann@example.com', gender: 'female' });
    expect(own.body).not.toHaveProperty('password');

    const other = await bob.agent.get(`/api/users/${ann.user._id}`);
    expect(Object.keys(other.body).sort()).toEqual(['_id', 'name', 'photo']);
  });

  it('changes only editable fields and re-hashes a new password', async () => {
    const { user, agent } = await signUp(app);
    const res = await agent
      .patch(`/api/users/${user._id}`)
      .field('name', 'Annie')
      .field('login', 'hijack@example.com')
      .field('currentPassword', 'secret123')
      .field('password', 'brand-new-pass');

    expect(res.body).toMatchObject({ name: 'Annie', login: 'ann@example.com' });

    const login = await app.request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'brand-new-pass');
    expect(login.body).toMatchObject({ name: 'Annie' });
  });

  it.each([
    ['missing', undefined],
    ['wrong', 'not-my-password']
  ])('refuses a password change with a %s current password', async (_case, current) => {
    const { user, agent } = await signUp(app);
    const req = agent
      .patch(`/api/users/${user._id}`)
      .field('name', 'Annie')
      .field('password', 'brand-new-pass');
    if (current) req.field('currentPassword', current);
    const res = await req;

    expect(res.status).toBe(403);
    // Nothing changed: neither the password nor the other fields
    const login = await app.request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(login.body).toMatchObject({ name: 'Ann' });
  });

  it('stops guessing the current password, without blocking other profile edits', async () => {
    const { user, agent } = await signUp(app);
    const patch = (body: object) => agent.patch(`/api/users/${user._id}`).send(body);
    const guess = (currentPassword: string) =>
      patch({ password: 'brand-new-pass', currentPassword });

    // All at once: parallel guesses must not slip through either
    const { limit } = PASSWORD_GUESS_LIMIT;
    const answers = await Promise.all(
      Array.from({ length: limit + 5 }, (_, i) => guess(`wrong-guess-${i}`))
    );
    expect(answers.filter(res => res.status === 403)).toHaveLength(limit);
    expect(answers.filter(res => res.status === 429)).toHaveLength(5);

    expect((await guess('secret123')).status).toBe(429);
    expect((await patch({ name: 'Annie' })).status).toBe(200);
  });

  it('does not count successful password changes as guesses', async () => {
    const { user, agent } = await signUp(app);
    let current = 'secret123';
    for (let i = 0; i <= PASSWORD_GUESS_LIMIT.limit; i++) {
      const password = `brand-new-pass-${i}`;
      const res = await agent
        .patch(`/api/users/${user._id}`)
        .send({ password, currentPassword: current });
      expect(res.status).toBe(200);
      current = password;
    }
  });

  it('signs out the other sessions after a password change and keeps this one', async () => {
    const { user, agent } = await signUp(app);
    const other = supertest.agent(app.app);
    await other
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect((await other.get('/api/me')).status).toBe(200);

    const res = await agent
      .patch(`/api/users/${user._id}`)
      .field('currentPassword', 'secret123')
      .field('password', 'brand-new-pass');

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('sessionVersion');
    expect((await agent.get('/api/me')).status).toBe(200);
    expect((await other.get('/api/me')).status).toBe(401);
  });

  it('keeps sessions of accounts created before session versions existed', async () => {
    const { user, agent } = await signUp(app);
    await User.updateOne({ _id: user._id }, { $unset: { sessionVersion: 1 } });
    expect((await agent.get('/api/me')).status).toBe(200);
  });

  it('does not ask for the current password when only the profile changes', async () => {
    const { user, agent } = await signUp(app);
    const res = await agent.patch(`/api/users/${user._id}`).field('name', 'Annie');
    expect(res.status).toBe(200);
  });

  it('keeps the password when the change form leaves it empty', async () => {
    const { user, agent } = await signUp(app);
    await agent.patch(`/api/users/${user._id}`).field('name', 'Annie');

    const login = await app.request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(login.body).toMatchObject({ name: 'Annie' });
  });

  it('answers 404 for malformed ids instead of crashing', async () => {
    const { agent } = await signUp(app);
    const res = await agent.get(`/api/users/not-an-id`);
    expect(res.status).toBe(404);
  });
});

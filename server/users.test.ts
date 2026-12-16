import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from './models/User.ts';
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
      .post('/api/new-user')
      .field('login', 'ANN@example.com')
      .field('name', 'Other')
      .field('password', 'secret123');

    expect(res.status).toBe(409);
  });

  it('requires name and password on registration', async () => {
    const res = await app.request.post('/api/new-user').field('login', 'x@example.com');
    expect(res.status).toBe(400);
  });

  it('logs in with the right password only', async () => {
    await registerUser(app.request);

    const ok = await app.request
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(ok.body).toMatchObject({ name: 'Ann' });
    expect(ok.body).not.toHaveProperty('password');

    const wrong = await app.request
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'nope-nope');
    expect(wrong.body).toBe(false);
  });

  it('lists only public profiles: no logins (emails), passwords or personal data', async () => {
    await registerUser(app.request, {
      login: 'bob@example.com',
      name: 'Bob',
      foto: await placeUpload(app, 'user-bob.png'),
      gender: 'male',
      date: '1990-01-01'
    });
    const { agent } = await signUp(app);
    const res = await agent.get('/api/get-users-list');

    // Your own profile is not in the list
    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0]).sort()).toEqual(['_id', 'foto', 'name']);
  });

  it('returns the full profile only to its owner', async () => {
    const ann = await signUp(app, { gender: 'female' });
    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });

    const own = await ann.agent.post('/api/get-user-id').field('_id', ann.user._id);
    expect(own.body).toMatchObject({ login: 'ann@example.com', gender: 'female' });
    expect(own.body).not.toHaveProperty('password');

    const other = await bob.agent.post('/api/get-user-id').field('_id', ann.user._id);
    expect(Object.keys(other.body).sort()).toEqual(['_id', 'foto', 'name']);
  });

  it('changes only editable fields and re-hashes a new password', async () => {
    const { user, agent } = await signUp(app);
    const res = await agent
      .post('/api/change-user')
      .field('_id', user._id)
      .field('name', 'Annie')
      .field('login', 'hijack@example.com')
      .field('currentPassword', 'secret123')
      .field('password', 'brand-new-pass');

    expect(res.body).toMatchObject({ name: 'Annie', login: 'ann@example.com' });

    const login = await app.request
      .post('/api/get-user')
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
      .post('/api/change-user')
      .field('_id', user._id)
      .field('name', 'Annie')
      .field('password', 'brand-new-pass');
    if (current) req.field('currentPassword', current);
    const res = await req;

    expect(res.status).toBe(403);
    // Nothing changed: neither the password nor the other fields
    const login = await app.request
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(login.body).toMatchObject({ name: 'Ann' });
  });

  it('signs out the other sessions after a password change and keeps this one', async () => {
    const { user, agent } = await signUp(app);
    const other = supertest.agent(app.app);
    await other
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect((await other.get('/api/me')).status).toBe(200);

    const res = await agent
      .post('/api/change-user')
      .field('_id', user._id)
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
    const res = await agent.post('/api/change-user').field('_id', user._id).field('name', 'Annie');
    expect(res.status).toBe(200);
  });

  it('keeps the password when the change form leaves it empty', async () => {
    const { user, agent } = await signUp(app);
    await agent.post('/api/change-user').field('_id', user._id).field('name', 'Annie');

    const login = await app.request
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(login.body).toMatchObject({ name: 'Annie' });
  });

  it('answers 400 for malformed ids instead of crashing', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/get-user-id').field('_id', 'not-an-id');
    expect(res.status).toBe(400);
  });
});

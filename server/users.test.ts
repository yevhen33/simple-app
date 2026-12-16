import { describe, expect, it } from 'vitest';
import { User } from './models/User.ts';
import { registerUser, setupTestApp, signUp } from './test/setup.ts';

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

  it('lists users without passwords', async () => {
    const { agent } = await signUp(app);
    const res = await agent.get('/api/get-users-list');

    expect(res.body).toHaveLength(1);
    expect(res.body[0]).not.toHaveProperty('password');
  });

  it('changes only editable fields and re-hashes a new password', async () => {
    const { user, agent } = await signUp(app);
    const res = await agent
      .post('/api/change-user')
      .field('_id', user._id)
      .field('name', 'Annie')
      .field('login', 'hijack@example.com')
      .field('password', 'brand-new-pass');

    expect(res.body).toMatchObject({ name: 'Annie', login: 'ann@example.com' });

    const login = await app.request
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'brand-new-pass');
    expect(login.body).toMatchObject({ name: 'Annie' });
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

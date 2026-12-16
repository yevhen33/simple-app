import { Jimp } from 'jimp';
import supertest from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';
import { logger } from './lib/logger.ts';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import {
  placeUpload,
  registerUser,
  setupTestApp,
  signUp,
  testSession,
  type Agent
} from './test/setup.ts';

const app = setupTestApp();

const ID = '000000000000000000000001';
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const PROTECTED_ROUTES: ReadonlyArray<readonly [Method, string]> = [
  ['get', '/api/me'],
  ['get', '/api/ice-servers'],
  ['get', '/api/users'],
  ['get', `/api/users/${ID}`],
  ['patch', `/api/users/${ID}`],
  ['delete', `/api/users/${ID}`],
  ['delete', '/api/uploads/a.png'],
  ['post', '/api/uploads/a.png/filters'],
  ['delete', '/api/uploads/a.png/filters'],
  ['get', '/api/posts'],
  ['get', '/api/posts/count'],
  ['post', '/api/posts'],
  ['get', `/api/posts/${ID}`],
  ['patch', `/api/posts/${ID}`],
  ['delete', `/api/posts/${ID}`],
  ['get', `/api/posts/${ID}/likes`],
  ['put', `/api/posts/${ID}/likes`],
  ['delete', `/api/posts/${ID}/likes`],
  ['get', `/api/posts/${ID}/comments`],
  ['get', `/api/posts/${ID}/comments/count`],
  ['post', `/api/posts/${ID}/comments`],
  ['get', `/api/comments/${ID}`],
  ['patch', `/api/comments/${ID}`],
  ['delete', `/api/comments/${ID}`],
  ['get', `/api/comments/${ID}/likes`],
  ['put', `/api/comments/${ID}/likes`],
  ['delete', `/api/comments/${ID}/likes`]
];

function sessionCookie(res: supertest.Response): string | undefined {
  const cookies = res.headers['set-cookie'] as unknown as string[] | undefined;
  return cookies?.find(cookie => cookie.startsWith('sid='));
}

function login(
  client: Agent | ReturnType<typeof supertest>,
  password = 'secret123',
  email = 'ann@example.com'
) {
  return client.post('/api/session').field('login', email).field('password', password);
}

describe('without a session', () => {
  it.each(PROTECTED_ROUTES)('%s %s answers 401', async (method, route) => {
    const res = await app.request[method](route);
    expect(res.status).toBe(401);
  });

  it('a 401 does not leak data even when the body names a real user', async () => {
    const user = await registerUser(app.request);
    const res = await app.request.patch(`/api/users/${user._id}`).field('password', 'hacked123');
    expect(res.status).toBe(401);
    expect((await login(app.request)).body).toMatchObject({ name: 'Ann' });
  });
});

describe('login, me and logout', () => {
  it('login sets an httpOnly, SameSite=Lax session cookie', async () => {
    await registerUser(app.request);
    const res = await login(app.request);

    const cookie = sessionCookie(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('a failed login gives no session', async () => {
    await registerUser(app.request);
    const res = await login(app.request, 'wrong-password');

    expect(res.status).toBe(401);
    expect(sessionCookie(res)).toBeUndefined();
  });

  it('registration alone does not sign in', async () => {
    const agent = supertest.agent(app.app);
    await registerUser(agent);
    expect((await agent.get('/api/me')).status).toBe(401);
  });

  it('/api/me returns the signed-in user without the password', async () => {
    const { agent, user } = await signUp(app);
    const res = await agent.get('/api/me');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ _id: user._id, name: 'Ann' });
    expect(res.body).not.toHaveProperty('password');
  });

  it('logout revokes the session on the server, not only in the browser', async () => {
    await registerUser(app.request);
    const res = await login(app.request);
    const cookie = sessionCookie(res)?.split(';')[0] ?? '';

    expect((await app.request.get('/api/me').set('Cookie', cookie)).status).toBe(200);
    const out = await app.request.delete('/api/session').set('Cookie', cookie);
    expect(sessionCookie(out)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await app.request.get('/api/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('a new login gets a new session id (no session fixation)', async () => {
    await registerUser(app.request);
    await registerUser(app.request, { login: 'bob@example.com', name: 'Bob' });
    const first = sessionCookie(await login(app.request))?.split(';')[0] ?? '';

    const second = await app.request
      .post('/api/session')
      .set('Cookie', first)
      .field('login', 'bob@example.com')
      .field('password', 'secret123');
    const secondCookie = sessionCookie(second)?.split(';')[0];

    expect(secondCookie).toBeDefined();
    expect(secondCookie).not.toBe(first);
    expect((await app.request.get('/api/me').set('Cookie', first)).status).toBe(401);
  });

  it('logout without a session is harmless', async () => {
    expect((await app.request.delete('/api/session')).status).toBe(204);
  });

  it('a session of a deleted user stops working', async () => {
    const { agent, user } = await signUp(app);
    await User.findByIdAndDelete(user._id);
    expect((await agent.get('/api/posts')).status).toBe(401);
  });

  it('marks the cookie Secure when configured, behind an HTTPS proxy', async () => {
    const secureApp = createApp({
      uploadsDir: app.uploadsDir,
      sessionMiddleware: testSession(true),
      trustProxy: 1
    });
    await registerUser(app.request);
    const res = await supertest(secureApp)
      .post('/api/session')
      .set('X-Forwarded-Proto', 'https')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');

    expect(sessionCookie(res)).toMatch(/;\s*Secure/i);
  });
});

it('refuses to log in, loudly, when a Secure cookie could not reach the browser', async () => {
  const insecureApp = createApp({
    uploadsDir: app.uploadsDir,
    sessionMiddleware: testSession(true)
  });
  await registerUser(app.request);
  const loggedError = vi.spyOn(logger, 'error');

  const res = await login(supertest(insecureApp));

  expect(res.status).toBe(500);
  expect(loggedError).toHaveBeenCalled();
});

describe('the acting user comes from the session', () => {
  let ann: Agent;
  let annId: string;
  let bob: Agent;
  let bobId: string;

  beforeEach(async () => {
    ({
      agent: ann,
      user: { _id: annId }
    } = await signUp(app));
    ({
      agent: bob,
      user: { _id: bobId }
    } = await signUp(app, { login: 'bob@example.com', name: 'Bob' }));
  });

  it('ignores "user" in the body of a new post', async () => {
    const res = await ann
      .post('/api/posts')
      .field('user', bobId)
      .field('imageSrc', await placeUpload(app, 'p.png'));
    expect(res.status).toBe(201);
    expect(res.body.user._id).toBe(annId);
  });

  it('ignores "author" in the body of a new comment', async () => {
    const post = await Post.create({ user: annId, imageSrc: 'p.png' });
    const res = await ann
      .post(`/api/posts/${post._id.toString()}/comments`)
      .field('content', 'hi')
      .field('author', bobId);
    expect(res.body.author._id).toBe(annId);
  });

  it('post likes change only for the acting user', async () => {
    const post = await Post.create({ user: annId, imageSrc: 'p.png', likes: [bobId] });
    const id = post._id.toString();

    // Ann likes the post: only her own like is added, Bob's stays
    const liked = await ann.put(`/api/posts/${id}/likes`).field('likes', JSON.stringify([annId]));
    expect(liked.body.likes.sort()).toEqual([annId, bobId].sort());

    // Ann takes her like back; a body naming other users changes nothing for them
    const unliked = await ann
      .delete(`/api/posts/${id}/likes`)
      .field('likes', JSON.stringify([bobId, 'someone-else']));
    expect(unliked.body.likes).toEqual([bobId]);
  });

  it('comment likes change only for the acting user', async () => {
    const post = await Post.create({ user: annId, imageSrc: 'p.png' });
    const comment = await Comment.create({ content: 'c', author: annId, post: post._id });

    const res = await bob.put(`/api/comments/${comment._id.toString()}/likes`).field('user', annId);
    expect(res.body).toEqual([bobId]);
  });
});

describe('rate limiting', () => {
  const strict = { limit: 2, windowMs: 60_000 };

  it('limits login attempts per IP', async () => {
    const limited = supertest(
      createApp({
        uploadsDir: app.uploadsDir,
        sessionMiddleware: testSession(),
        authRateLimit: strict
      })
    );
    await registerUser(app.request);

    expect((await login(limited, 'wrong-1')).status).toBe(401);
    expect((await login(limited, 'wrong-2')).status).toBe(401);
    const blocked = await login(limited);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'Too many attempts, try again later' });
  });

  it('limits registration per IP', async () => {
    const limited = supertest(
      createApp({
        uploadsDir: app.uploadsDir,
        sessionMiddleware: testSession(),
        authRateLimit: strict
      })
    );
    await registerUser(limited, { login: 'a@example.com' });
    await registerUser(limited, { login: 'b@example.com' });
    const res = await limited
      .post('/api/users')
      .field('login', 'c@example.com')
      .field('name', 'C')
      .field('password', 'secret123');
    expect(res.status).toBe(429);
  });

  it('counts each client apart behind a trusted proxy', async () => {
    const limited = supertest(
      createApp({
        uploadsDir: app.uploadsDir,
        sessionMiddleware: testSession(),
        authRateLimit: strict,
        trustProxy: 1
      })
    );
    const attempt = (ip: string) =>
      limited
        .post('/api/session')
        .set('X-Forwarded-For', ip)
        .field('login', 'nobody@example.com')
        .field('password', 'x');

    await attempt('203.0.113.1');
    await attempt('203.0.113.1');
    expect((await attempt('203.0.113.1')).status).toBe(429);
    expect((await attempt('203.0.113.2')).status).toBe(401);
  });

  it('limits anonymous uploads per IP and signed-in uploads per user', async () => {
    const limitedApp = createApp({
      uploadsDir: app.uploadsDir,
      sessionMiddleware: testSession(),
      authRateLimit: strict,
      userUploadRateLimit: { limit: 3, windowMs: 60_000 }
    });
    const png = await new Jimp({ width: 2, height: 2, color: 0xff0000ff }).getBuffer('image/png');
    const upload = (client: Agent | ReturnType<typeof supertest>) =>
      client
        .post('/api/uploads')
        .attach('image', png, { filename: 'a.png', contentType: 'image/png' });

    const anonymous = supertest(limitedApp);
    await upload(anonymous);
    await upload(anonymous);
    expect((await upload(anonymous)).status).toBe(429);

    // Signed-in users get their own, separate budget
    await registerUser(app.request);
    const agent = supertest.agent(limitedApp);
    await login(agent);
    for (let i = 0; i < 3; i++) expect((await upload(agent)).status).toBe(201);
    expect((await upload(agent)).status).toBe(429);

    await registerUser(app.request, { login: 'bob@example.com' });
    const other = supertest.agent(limitedApp);
    await login(other, 'secret123', 'bob@example.com');
    expect((await upload(other)).status).toBe(201);
  });
});

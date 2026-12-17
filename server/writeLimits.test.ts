import { describe, expect, it } from 'vitest';
import { WRITE_LIMITS } from './lib/writeLimits.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

async function createPost(agent: Agent) {
  return agent
    .post('/api/posts')
    .field('imageSrc', await placeUpload(app, `p${Math.random()}.png`));
}

describe('unconfirmed accounts', () => {
  it('cannot like or report, but can take a like back', async () => {
    const ann = await signUp(app);
    const post = (await createPost(ann.agent)).body._id as string;
    const comment = (await ann.agent.post(`/api/posts/${post}/comments`).field('content', 'hi'))
      .body._id as string;
    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' }, { confirmed: false });

    for (const path of [`/api/posts/${post}/likes`, `/api/comments/${comment}/likes`]) {
      const like = await bob.agent.put(path);
      expect(like.status).toBe(403);
      expect(like.body.error).toBe('Email not confirmed');
      expect((await bob.agent.delete(path)).status).toBe(200);
    }
    const report = await bob.agent
      .post('/api/reports')
      .send({ target: 'post', id: post, reason: 'spam' });
    expect(report.status).toBe(403);
  });
});

describe('per-user write limits', () => {
  it(`${WRITE_LIMITS.posts.limit} posts an hour, then 429; another user is not affected`, async () => {
    const ann = await signUp(app);
    for (let i = 0; i < WRITE_LIMITS.posts.limit; i++) {
      expect((await createPost(ann.agent)).status).toBe(201);
    }
    const over = await createPost(ann.agent);
    expect(over.status).toBe(429);

    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
    expect((await createPost(bob.agent)).status).toBe(201);
  });

  it(`${WRITE_LIMITS.comments.limit} comments an hour`, async () => {
    const ann = await signUp(app);
    const post = (await createPost(ann.agent)).body._id as string;
    const comment = () => ann.agent.post(`/api/posts/${post}/comments`).field('content', 'x');
    for (let i = 0; i < WRITE_LIMITS.comments.limit; i++) {
      expect((await comment()).status).toBe(201);
    }
    expect((await comment()).status).toBe(429);
  });

  it(`${WRITE_LIMITS.likes.limit} likes an hour across posts and comments; unliking is free`, async () => {
    const ann = await signUp(app);
    const post = (await createPost(ann.agent)).body._id as string;
    const comment = (await ann.agent.post(`/api/posts/${post}/comments`).field('content', 'hi'))
      .body._id as string;
    const half = WRITE_LIMITS.likes.limit / 2;
    for (let i = 0; i < half; i++) await ann.agent.put(`/api/posts/${post}/likes`);
    for (let i = 0; i < half; i++) await ann.agent.put(`/api/comments/${comment}/likes`);

    expect((await ann.agent.put(`/api/posts/${post}/likes`)).status).toBe(429);
    expect((await ann.agent.delete(`/api/posts/${post}/likes`)).status).toBe(200);
  });
});

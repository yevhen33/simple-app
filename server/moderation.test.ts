import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { parseAdminEmails } from './lib/moderation.ts';
import { Report } from './models/Report.ts';
import { User } from './models/User.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp({ adminEmails: ['mod@example.com'] });

async function createPost(agent: Agent, title = 'A post'): Promise<string> {
  const res = await agent
    .post('/api/posts')
    .field('imageSrc', await placeUpload(app, `p${Date.now()}${Math.random()}.png`))
    .field('title', title);
  return res.body._id as string;
}

async function addComment(agent: Agent, postId: string, content: string, parentId?: string) {
  const req = agent.post(`/api/posts/${postId}/comments`).field('content', content);
  if (parentId) req.field('parentId', parentId);
  return (await req).body._id as string;
}

async function users() {
  const ann = await signUp(app);
  const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
  const mod = await signUp(app, { login: 'MOD@example.com', name: 'Mod' });
  return { ann, bob, mod };
}

describe('parseAdminEmails', () => {
  it('splits, trims, lowercases and drops empty entries', () => {
    expect(parseAdminEmails(' A@x.com, ,b@y.com ')).toEqual(['a@x.com', 'b@y.com']);
    expect(parseAdminEmails(undefined)).toEqual([]);
  });
});

describe('moderators', () => {
  it('/api/me says who is a moderator, whatever the case of the login', async () => {
    const { ann, mod } = await users();
    expect((await ann.agent.get('/api/me')).body.isModerator).toBe(false);
    expect((await mod.agent.get('/api/me')).body.isModerator).toBe(true);
  });

  it("a moderator's address gives no rights until it is confirmed", async () => {
    const { ann } = await users();
    const post = await createPost(ann.agent);
    await User.updateOne({ login: 'mod@example.com' }, { emailVerified: false });
    const login = { login: 'mod@example.com', password: 'secret123' };
    const agent = supertest.agent(app.app);

    expect((await agent.post('/api/session').send(login)).body.isModerator).toBe(false);
    expect((await agent.get('/api/me')).body.isModerator).toBe(false);
    expect((await agent.get('/api/reports')).status).toBe(403);
    expect((await agent.delete(`/api/posts/${post}`)).status).toBe(403);

    await User.updateOne({ login: 'mod@example.com' }, { emailVerified: true });
    expect((await agent.get('/api/me')).body.isModerator).toBe(true);
  });

  it('the login answer says it too, so the client knows without asking /api/me', async () => {
    await users();
    const login = (name: string) =>
      app.request.post('/api/session').send({ login: name, password: 'secret123' });
    expect((await login('mod@example.com')).body.isModerator).toBe(true);
    expect((await login('ann@example.com')).body.isModerator).toBe(false);
  });

  it("a non-moderator still cannot delete someone else's post or comment", async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    const comment = await addComment(ann.agent, post, 'mine');

    expect((await bob.agent.delete(`/api/posts/${post}`)).status).toBe(403);
    expect((await bob.agent.delete(`/api/comments/${comment}`)).status).toBe(403);
  });

  it("a moderator can delete anyone's comment (with its replies) and post", async () => {
    const { ann, bob, mod } = await users();
    const post = await createPost(ann.agent);
    const comment = await addComment(bob.agent, post, 'rude');
    await addComment(ann.agent, post, 'a reply', comment);

    expect((await mod.agent.delete(`/api/comments/${comment}`)).status).toBe(204);
    expect((await ann.agent.get(`/api/posts/${post}/comments/count`)).body).toBe(0);

    expect((await mod.agent.delete(`/api/posts/${post}`)).status).toBe(204);
    expect((await ann.agent.get(`/api/posts/${post}`)).status).toBe(404);
  });
});

describe('reports', () => {
  it('reports a post once; a second report from the same user is refused', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    const report = { target: 'post', id: post, reason: 'spam' };

    expect((await bob.agent.post('/api/reports').send(report)).status).toBe(201);
    const again = await bob.agent.post('/api/reports').send(report);
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('You have already reported this');
  });

  it('refuses bad targets, missing content, empty reasons and your own content', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    const send = (body: object) => bob.agent.post('/api/reports').send(body);

    expect((await send({ target: 'user', id: post, reason: 'x' })).status).toBe(400);
    expect((await send({ target: 'post', id: post, reason: '  ' })).status).toBe(400);
    expect((await send({ target: 'post', id: 'nope', reason: 'x' })).status).toBe(404);
    expect((await send({ target: 'comment', id: post, reason: 'x' })).status).toBe(404);
    const own = await ann.agent
      .post('/api/reports')
      .send({ target: 'post', id: post, reason: 'x' });
    expect(own.status).toBe(400);
    expect((await app.request.post('/api/reports').send({})).status).toBe(401);
  });

  it('only moderators see the queue, with the content, and can close reports', async () => {
    const { ann, bob, mod } = await users();
    const post = await createPost(ann.agent, 'Buy now');
    const comment = await addComment(ann.agent, post, 'click here');
    await bob.agent.post('/api/reports').send({ target: 'post', id: post, reason: 'spam' });
    await bob.agent.post('/api/reports').send({ target: 'comment', id: comment, reason: 'link' });

    expect((await bob.agent.get('/api/reports')).status).toBe(403);
    const queue = await mod.agent.get('/api/reports');
    expect(queue.status).toBe(200);
    expect(queue.body).toHaveLength(2);
    expect(queue.body[0]).toMatchObject({
      targetType: 'comment',
      reason: 'link',
      reporter: { name: 'Bob' },
      content: { text: 'click here', author: { name: 'Ann' }, link: `#comments:${post}` }
    });
    expect(queue.body[1].content.text).toContain('Buy now');

    const id = queue.body[0]._id as string;
    expect((await bob.agent.patch(`/api/reports/${id}`).send({ status: 'closed' })).status).toBe(
      403
    );
    expect((await mod.agent.patch(`/api/reports/${id}`).send({ status: 'open' })).status).toBe(400);
    const closed = await mod.agent.patch(`/api/reports/${id}`).send({ status: 'closed' });
    expect(closed.body.status).toBe('closed');
    expect((await mod.agent.get('/api/reports')).body).toHaveLength(1);
  });

  it('reports go away with the content they are about', async () => {
    const { ann, bob, mod } = await users();
    const post = await createPost(ann.agent);
    const comment = await addComment(ann.agent, post, 'c');
    await bob.agent.post('/api/reports').send({ target: 'post', id: post, reason: 'r' });
    await bob.agent.post('/api/reports').send({ target: 'comment', id: comment, reason: 'r' });

    await mod.agent.delete(`/api/posts/${post}`);

    expect(await Report.countDocuments()).toBe(0);
  });

  it("deleting an account drops that user's reports and the reports on their comments", async () => {
    const { ann, bob } = await users();
    const bobPost = await createPost(bob.agent);
    const annComment = await addComment(ann.agent, bobPost, 'c');
    await bob.agent.post('/api/reports').send({ target: 'comment', id: annComment, reason: 'r' });
    const annPost = await createPost(ann.agent);
    await bob.agent.post('/api/reports').send({ target: 'post', id: annPost, reason: 'r' });
    expect(await Report.countDocuments()).toBe(2);

    await ann.agent.delete(`/api/users/${ann.user._id}`);
    expect(await Report.countDocuments()).toBe(0);
  });
});

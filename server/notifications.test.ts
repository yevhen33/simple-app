import { describe, expect, it } from 'vitest';
import { Notification } from './models/Notification.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

async function createPost(agent: Agent): Promise<string> {
  const res = await agent
    .post('/api/posts')
    .field('imageSrc', await placeUpload(app, `p${Math.random()}.png`));
  return res.body._id as string;
}

async function addComment(agent: Agent, postId: string, parentId?: string): Promise<string> {
  const req = agent.post(`/api/posts/${postId}/comments`).field('content', 'hello');
  if (parentId) req.field('parentId', parentId);
  return (await req).body._id as string;
}

async function users() {
  const ann = await signUp(app);
  const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
  return { ann, bob };
}

const types = async (agent: Agent) =>
  ((await agent.get('/api/notifications')).body as Array<{ type: string }>).map(n => n.type);

describe('notifications', () => {
  it('a like on your post notifies you once, however often it is undone and redone', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);

    await bob.agent.put(`/api/posts/${post}/likes`);
    await bob.agent.delete(`/api/posts/${post}/likes`);
    await bob.agent.put(`/api/posts/${post}/likes`);

    const list = await ann.agent.get('/api/notifications');
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      type: 'post-like',
      actor: { _id: bob.user._id, name: 'Bob' },
      post,
      comment: null,
      read: false
    });
    // Pushed live once, to Ann
    expect(app.pushed).toHaveLength(1);
    expect(app.pushed[0]).toMatchObject({ recipient: ann.user._id, data: { type: 'post-like' } });
  });

  it('your own likes, comments and replies notify nobody', async () => {
    const { ann } = await users();
    const post = await createPost(ann.agent);
    const comment = await addComment(ann.agent, post);
    await addComment(ann.agent, post, comment);
    await ann.agent.put(`/api/posts/${post}/likes`);
    await ann.agent.put(`/api/comments/${comment}/likes`);

    expect(await Notification.countDocuments()).toBe(0);
    expect(app.pushed).toEqual([]);
  });

  it('comments notify the post author, replies the comment author, comment likes its author', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    const bobComment = await addComment(bob.agent, post);
    await addComment(ann.agent, post, bobComment);
    await ann.agent.put(`/api/comments/${bobComment}/likes`);

    expect(await types(ann.agent)).toEqual(['comment']);
    expect(await types(bob.agent)).toEqual(['comment-like', 'reply']);
  });

  it('counts unread ones and marks some or all as read', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    await addComment(bob.agent, post);
    await addComment(bob.agent, post);
    await bob.agent.put(`/api/posts/${post}/likes`);
    expect((await ann.agent.get('/api/notifications/unread-count')).body).toBe(3);

    const [first] = (await ann.agent.get('/api/notifications')).body as Array<{ _id: string }>;
    await ann.agent.post('/api/notifications/read').send({ ids: [first?._id] });
    expect((await ann.agent.get('/api/notifications/unread-count')).body).toBe(2);

    expect((await ann.agent.post('/api/notifications/read').send({})).status).toBe(204);
    expect((await ann.agent.get('/api/notifications/unread-count')).body).toBe(0);
    expect((await ann.agent.post('/api/notifications/read').send({ ids: 'x' })).status).toBe(400);
  });

  it('only shows and marks your own notifications', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    await bob.agent.put(`/api/posts/${post}/likes`);
    const [mine] = (await ann.agent.get('/api/notifications')).body as Array<{ _id: string }>;

    await bob.agent.post('/api/notifications/read').send({ ids: [mine?._id] });

    expect(await types(bob.agent)).toEqual([]);
    expect((await ann.agent.get('/api/notifications/unread-count')).body).toBe(1);
    expect((await app.request.get('/api/notifications')).status).toBe(401);
  });

  it('go away with the post, the comment or the account they are about', async () => {
    const { ann, bob } = await users();
    const post = await createPost(ann.agent);
    const comment = await addComment(bob.agent, post);
    await ann.agent.put(`/api/comments/${comment}/likes`);
    expect(await Notification.countDocuments()).toBe(2);

    await bob.agent.delete(`/api/comments/${comment}`);
    expect(await types(bob.agent)).toEqual([]);

    await bob.agent.put(`/api/posts/${post}/likes`);
    await ann.agent.delete(`/api/posts/${post}`);
    expect(await Notification.countDocuments()).toBe(0);

    const other = await createPost(ann.agent);
    await bob.agent.put(`/api/posts/${other}/likes`);
    await bob.agent.delete(`/api/users/${bob.user._id}`);
    expect(await Notification.countDocuments()).toBe(0);
  });

  it('expire after 90 days through a TTL index', async () => {
    await Notification.syncIndexes();
    const ttl = (await Notification.collection.indexes()).find(i => i.key.created === 1);
    expect(ttl?.expireAfterSeconds).toBe(90 * 24 * 60 * 60);
  });
});

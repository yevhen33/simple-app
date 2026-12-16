import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();
let userId: string;
let ann: Agent;

async function createPost(title: string, created?: Date) {
  const res = await ann
    .post('/api/posts')
    .field('title', title)
    .field('description', `About ${title}`)
    .field('imageSrc', await placeUpload(app, `${title}.png`));
  if (created) await Post.findByIdAndUpdate(res.body._id, { created });
  return res.body as { _id: string; user: { name: string } };
}

beforeEach(async () => {
  const signedIn = await signUp(app);
  ann = signedIn.agent;
  userId = signedIn.user._id;
});

describe('posts API', () => {
  it('creates a post with its author populated', async () => {
    const post = await createPost('first');
    expect(post.user.name).toBe('Ann');
  });

  it('pages and sorts posts by date', async () => {
    await createPost('old', new Date('2020-01-01'));
    await createPost('mid', new Date('2021-01-01'));
    await createPost('new', new Date('2022-01-01'));

    const newest = await ann.get('/api/posts').query({ order: 'newest', page: '1', limit: '2' });
    expect(newest.body.map((p: { title: string }) => p.title)).toEqual(['new', 'mid']);

    const oldestSecondPage = await ann
      .get('/api/posts')
      .query({ order: 'oldest', page: '2', limit: '2' });
    expect(oldestSecondPage.body.map((p: { title: string }) => p.title)).toEqual(['new']);

    expect((await ann.get('/api/posts/count')).body).toBe(3);
  });

  it('counts and lists only my posts', async () => {
    await createPost('mine');
    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
    await bob.agent.post('/api/posts').field('imageSrc', await placeUpload(app, 'bob.png'));

    const count = await ann.get('/api/posts/count').query({ author: userId });
    expect(count.body).toBe(1);

    const mine = await ann.get('/api/posts').query({ author: userId });
    expect(mine.body).toHaveLength(1);
  });

  it('edits only title, description and image', async () => {
    const post = await createPost('draft');
    const res = await ann
      .patch(`/api/posts/${post._id}`)
      .field('title', 'final')
      .field('user', 'someone-else');

    expect(res.body).toMatchObject({ title: 'final', user: userId });
  });

  it('likes and unlikes with the "liked" flag, idempotently', async () => {
    const post = await createPost('flag');
    const like = (liked: string) =>
      ann[liked === 'true' ? 'put' : 'delete'](`/api/posts/${post._id}/likes`);

    await like('true');
    expect((await like('true')).body.likes).toEqual([userId]);
    expect((await like('false')).body.likes).toEqual([]);
  });

  it('lists who liked a post', async () => {
    const post = await createPost('liked');
    await ann.put(`/api/posts/${post._id}/likes`);

    const likes = await ann.get(`/api/posts/${post._id}/likes`);
    expect(likes.body.likes[0]).toMatchObject({ name: 'Ann' });
  });

  it('deleting a post removes its comments and image', async () => {
    const post = await createPost('doomed');
    const image = path.join(app.uploadsDir, 'doomed.png');
    await writeFile(image, 'x');
    await Comment.create({ content: 'bye!', author: userId, post: post._id });

    await ann.delete(`/api/posts/${post._id}`);

    expect(await Post.countDocuments()).toBe(0);
    expect(await Comment.countDocuments()).toBe(0);
    expect(existsSync(image)).toBe(false);
  });

  it('deleting a user removes their posts, comments and likes elsewhere', async () => {
    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
    const bobPost = await bob.agent
      .post('/api/posts')
      .field('imageSrc', await placeUpload(app, 'bob.png'));
    await createPost('ann-post');
    await Post.findByIdAndUpdate(bobPost.body._id, { likes: [userId] });
    await Comment.create({ content: 'nice one', author: userId, post: bobPost.body._id });

    const res = await ann.delete(`/api/users/${userId}`);
    expect(res.status).toBe(204);

    expect(await Post.countDocuments()).toBe(1);
    expect(await Comment.countDocuments()).toBe(0);
    expect((await Post.findById(bobPost.body._id))?.likes).toHaveLength(0);
  });
});

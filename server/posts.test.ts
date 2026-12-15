import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { registerUser, setupTestApp } from './test/setup.ts';

const app = setupTestApp();
let userId: string;

async function createPost(title: string, created?: Date) {
  const res = await app.request
    .post('/api/new-post')
    .field('user', userId)
    .field('titlePost', title)
    .field('descriptionPost', `About ${title}`)
    .field('imageSrc', `${title}.png`);
  if (created) await Post.findByIdAndUpdate(res.body._id, { created });
  return res.body as { _id: string; user: { name: string } };
}

beforeEach(async () => {
  userId = (await registerUser(app.request))._id;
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

    const newest = await app.request
      .post('/api/get-date-posts')
      .field('currentPage', '1')
      .field('limit', '2')
      .field('filter', '-1');
    expect(newest.body.map((p: { titlePost: string }) => p.titlePost)).toEqual(['new', 'mid']);

    const oldestSecondPage = await app.request
      .post('/api/get-date-posts')
      .field('currentPage', '2')
      .field('limit', '2')
      .field('filter', '1');
    expect(oldestSecondPage.body.map((p: { titlePost: string }) => p.titlePost)).toEqual(['new']);

    expect((await app.request.get('/api/get-count-posts')).body).toBe(3);
  });

  it('counts and lists only my posts', async () => {
    await createPost('mine');
    const other = await registerUser(app.request, { login: 'bob@example.com', name: 'Bob' });
    await app.request.post('/api/new-post').field('user', other._id).field('imageSrc', 'bob.png');

    const count = await app.request.post('/api/get-count-my-posts').field('_id', userId);
    expect(count.body).toBe(1);

    const mine = await app.request.post('/api/get-posts-id').field('_id', userId);
    expect(mine.body).toHaveLength(1);
  });

  it('edits only title, description and image', async () => {
    const post = await createPost('draft');
    const res = await app.request
      .post('/api/edit-post')
      .field('_id', post._id)
      .field('titlePost', 'final')
      .field('user', 'someone-else');

    expect(res.body).toMatchObject({ titlePost: 'final', user: userId });
  });

  it('stores likes without duplicates and rejects malformed lists', async () => {
    const post = await createPost('liked');
    const res = await app.request
      .post('/api/update-likes')
      .field('_id', post._id)
      .field('likes', JSON.stringify([userId, userId]));
    expect(res.body.likes).toEqual([userId]);

    const likes = await app.request.post('/api/get-post-likes').field('_id', post._id);
    expect(likes.body.likes[0]).toMatchObject({ name: 'Ann' });

    const bad = await app.request
      .post('/api/update-likes')
      .field('_id', post._id)
      .field('likes', 'a,b');
    expect(bad.status).toBe(400);
  });

  it('deleting a post removes its comments and image', async () => {
    const post = await createPost('doomed');
    const image = path.join(app.uploadsDir, 'doomed.png');
    await writeFile(image, 'x');
    await Comment.create({ content: 'bye!', author: userId, post: post._id });

    await app.request.delete('/api/delete-post').field('_id', post._id);

    expect(await Post.countDocuments()).toBe(0);
    expect(await Comment.countDocuments()).toBe(0);
    expect(existsSync(image)).toBe(false);
  });

  it('deleting a user removes their posts, comments and likes elsewhere', async () => {
    const other = await registerUser(app.request, { login: 'bob@example.com', name: 'Bob' });
    const bobPost = await app.request
      .post('/api/new-post')
      .field('user', other._id)
      .field('imageSrc', 'bob.png');
    await createPost('ann-post');
    await Post.findByIdAndUpdate(bobPost.body._id, { likes: [userId] });
    await Comment.create({ content: 'nice one', author: userId, post: bobPost.body._id });

    const res = await app.request.delete('/api/delete-user').field('_id', userId);
    expect(res.status).toBe(200);

    expect(await Post.countDocuments()).toBe(1);
    expect(await Comment.countDocuments()).toBe(0);
    expect((await Post.findById(bobPost.body._id))?.likes).toHaveLength(0);
  });
});

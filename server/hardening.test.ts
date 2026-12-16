import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { placeUpload, setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

describe('login enumeration', () => {
  it('runs bcrypt for an unknown login too, so timing does not reveal accounts', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');
    const res = await app.request
      .post('/api/get-user')
      .field('login', 'nobody@example.com')
      .field('password', 'whatever1');

    expect(res.body).toBe(false);
    expect(compare).toHaveBeenCalledTimes(1);
  });
});

describe('account deletion', () => {
  it('can be repeated after a failure part-way and then completes', async () => {
    const { agent, user } = await signUp(app);
    const post = await agent
      .post('/api/new-post')
      .field('imageSrc', await placeUpload(app, 'user-mine.png'));
    await agent.post('/api/new-comment').field('post', post.body._id).field('content', 'hello');

    // Simulate a crash after the posts are gone but before the comments are
    const deleteMany = Comment.deleteMany.bind(Comment);
    const failing = vi
      .spyOn(Comment, 'deleteMany')
      .mockImplementationOnce(deleteMany)
      .mockImplementationOnce(() => {
        throw new Error('connection lost');
      });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const first = await agent.delete('/api/delete-user').field('_id', user._id);
    expect(first.status).toBe(500);
    failing.mockRestore();

    // The account is still there, so the same request can finish the job
    expect(await User.exists({ _id: user._id })).not.toBeNull();
    const second = await agent.delete('/api/delete-user').field('_id', user._id);

    expect(second.status).toBe(200);
    expect(await User.exists({ _id: user._id })).toBeNull();
    expect(await Post.countDocuments({ user: user._id })).toBe(0);
    expect(await Comment.countDocuments({ author: user._id })).toBe(0);
  });
});

describe('indexes', () => {
  it('index the fields lists and cascades query by', async () => {
    await Promise.all([Post.syncIndexes(), Comment.syncIndexes()]);
    const keys = async (model: typeof Post | typeof Comment) =>
      (await model.listIndexes()).map(index => Object.keys(index.key as object).join(','));

    expect(await keys(Post)).toEqual(expect.arrayContaining(['created', 'user,created']));
    expect(await keys(Comment)).toEqual(
      expect.arrayContaining(['post,created', 'commentID', 'author'])
    );
  });
});

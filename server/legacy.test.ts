import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

/** Inserts a user the way the pre-2.0 server stored them: plain-text password, login as typed. */
async function insertLegacyUser(login: string, password: string) {
  const { insertedId } = await User.collection.insertOne({
    name: 'Old Timer',
    login,
    password,
    foto: '',
    gender: '',
    date: '',
    created: new Date()
  });
  return insertedId;
}

const login = (loginValue: string, password: string) =>
  app.request.post('/api/get-user').field('login', loginValue).field('password', password);

describe('accounts created before password hashing', () => {
  it('can still log in, and the password gets hashed on the way', async () => {
    const id = await insertLegacyUser('old@example.com', 'secret123');

    const res = await login('old@example.com', 'secret123');
    expect(res.body).toMatchObject({ name: 'Old Timer' });
    expect(res.body).not.toHaveProperty('password');

    const stored = await User.findById(id).select('+password');
    expect(stored?.password).toMatch(/^\$2[aby]\$/);

    // And the hashed password keeps working
    expect((await login('old@example.com', 'secret123')).body).toMatchObject({ name: 'Old Timer' });
  });

  it("can log in even when old profile fields break today's rules", async () => {
    const id = await insertLegacyUser('old2@example.com', 'short');
    await User.collection.updateOne({ _id: id }, { $set: { gender: 'other', date: '12.03.1990' } });

    const res = await login('old2@example.com', 'short');

    expect(res.body).toMatchObject({ login: 'old2@example.com' });
    const stored = await User.collection.findOne({ _id: id });
    expect(stored?.password).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a wrong plain-text password without rehashing', async () => {
    const id = await insertLegacyUser('old@example.com', 'secret123');

    expect((await login('old@example.com', 'secret12')).body).toBe(false);
    expect((await User.findById(id).select('+password'))?.password).toBe('secret123');
  });

  it('finds logins that were saved with capitals', async () => {
    await insertLegacyUser('Ann@Mail.com', 'secret123');

    expect((await login('ann@mail.com', 'secret123')).body).toMatchObject({
      login: 'Ann@Mail.com'
    });

    const duplicate = await app.request
      .post('/api/new-user')
      .field('login', 'ann@mail.com')
      .field('name', 'Ann')
      .field('password', 'secret123');
    expect(duplicate.status).toBe(409);
  });
});

describe('content left behind by deleted users', () => {
  it('shows a placeholder author for orphaned posts and comments', async () => {
    const ghost = new Types.ObjectId();
    const post = await Post.create({ user: ghost, imageSrc: 'x.png', titlePost: 'orphan' });
    await Comment.create({ content: 'still here', author: ghost, post: post._id });
    const { agent } = await signUp(app);

    const feed = await agent.get('/api/get-all-posts');
    expect(feed.body[0].user).toMatchObject({ _id: 'remote', name: 'Remote User' });

    const paged = await agent
      .post('/api/get-date-posts')
      .field('currentPage', '1')
      .field('limit', '5');
    expect(paged.body[0].user.name).toBe('Remote User');

    const title = await agent.post('/api/get-comment-title').field('_id', post._id.toString());
    expect(title.body.user.name).toBe('Remote User');

    const comments = await agent.post('/api/get-comments-post').field('_id', post._id.toString());
    expect(comments.body[0].author).toMatchObject({ name: 'Remote User' });
  });
});

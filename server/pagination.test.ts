import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './app.ts';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

let ann: Agent;
let annId: string;

beforeEach(async () => {
  ({
    agent: ann,
    user: { _id: annId }
  } = await signUp(app));
});

const TOTAL = MAX_PAGE_SIZE + 10;

async function insertPosts(count: number) {
  const base = Date.now();
  await Post.insertMany(
    Array.from({ length: count }, (_, i) => ({
      user: annId,
      imageSrc: 'x.png',
      title: `post ${i}`,
      created: new Date(base - i * 1000)
    }))
  );
}

describe('posts', () => {
  beforeEach(() => insertPosts(TOTAL));

  it.each([
    [
      'oldest first',
      (limit?: string) =>
        ann.get('/api/posts').query({ order: 'oldest', ...(limit ? { limit } : {}) })
    ],
    [
      'by author',
      (limit?: string) =>
        ann.get('/api/posts').query({ author: annId, ...(limit ? { limit } : {}) })
    ],
    ['newest first', (limit?: string) => ann.get('/api/posts').query(limit ? { limit } : {})]
  ])('%s pages by default and caps the limit', async (_name, list) => {
    expect((await list()).body).toHaveLength(DEFAULT_PAGE_SIZE);
    expect((await list('1000000')).body).toHaveLength(MAX_PAGE_SIZE);
    expect((await list('3')).body).toHaveLength(3);
  });

  it('get-all-posts walks pages newest first', async () => {
    const page = (n: number) => ann.get('/api/posts').query({ page: n, limit: 25 });
    const titles = [...(await page(1)).body, ...(await page(2)).body, ...(await page(3)).body].map(
      (post: { title: string }) => post.title
    );
    expect(titles).toHaveLength(TOTAL);
    expect(titles[0]).toBe('post 0');
    expect(new Set(titles).size).toBe(TOTAL);
  });
});

describe('users list', () => {
  beforeEach(async () => {
    await User.insertMany(
      Array.from({ length: TOTAL }, (_, i) => ({
        name: `user ${i}`,
        login: `user${i}@example.com`,
        password: 'x'
      }))
    );
  });

  it('pages by default, caps the limit and leaves you out', async () => {
    expect((await ann.get('/api/users')).body).toHaveLength(DEFAULT_PAGE_SIZE);
    expect((await ann.get('/api/users').query({ limit: 1000 })).body).toHaveLength(MAX_PAGE_SIZE);

    const last = await ann.get('/api/users').query({ page: 2, limit: MAX_PAGE_SIZE });
    expect(last.body).toHaveLength(TOTAL - MAX_PAGE_SIZE);
    const names = last.body.map((user: { name: string }) => user.name);
    expect(names).not.toContain('Ann');
  });
});

describe('comments', () => {
  let postId: string;

  beforeEach(async () => {
    const post = await Post.create({ user: annId, imageSrc: 'x.png' });
    postId = post._id.toString();
    const base = Date.now();
    const topLevel = await Comment.insertMany(
      Array.from({ length: TOTAL }, (_, i) => ({
        post: postId,
        author: annId,
        content: `comment ${i}`,
        created: new Date(base + i * 1000)
      }))
    );
    const first = topLevel[0];
    const last = topLevel.at(-1);
    if (!first || !last) throw new Error('No comments inserted');
    // Two replies to the first comment, one to the last
    await Comment.insertMany(
      [first, first, last].map((parent, i) => ({
        post: postId,
        author: annId,
        content: `reply ${i}`,
        parentId: parent._id.toString()
      }))
    );
  });

  it('pages top-level comments and sends only the replies of that page', async () => {
    const first = await ann.get(`/api/posts/${postId}/comments`);
    const topLevel = first.body.filter((c: { parentId?: string }) => !c.parentId);
    const replies = first.body.filter((c: { parentId?: string }) => c.parentId);

    expect(topLevel).toHaveLength(DEFAULT_PAGE_SIZE);
    expect(topLevel[0].content).toBe('comment 0');
    expect(replies.map((r: { content: string }) => r.content)).toEqual(['reply 0', 'reply 1']);

    const capped = await ann
      .get(`/api/posts/${postId}/comments`)
      .query({ limit: '1000', page: '2' });
    const cappedTop = capped.body.filter((c: { parentId?: string }) => !c.parentId);
    expect(cappedTop).toHaveLength(TOTAL - MAX_PAGE_SIZE);
    expect(capped.body.at(-1).content).toBe('reply 2');
  });

  it('sends the comment count of each post along with the feed, in one query', async () => {
    const quiet = await Post.create({ user: annId, imageSrc: 'y.png' });
    const aggregate = vi.spyOn(Comment, 'aggregate');
    const count = vi.spyOn(Comment, 'countDocuments');
    const feed = await ann.get('/api/posts').query({ limit: '50' });

    expect(feed.body[0]).toMatchObject({ user: { name: 'Ann' }, likes: [] });
    const counts = new Map(
      feed.body.map((p: { _id: string; commentCount: number }) => [p._id, p.commentCount])
    );
    expect(counts.get(postId)).toBe(TOTAL + 3);
    expect(counts.get(quiet._id.toString())).toBe(0);
    expect(aggregate).toHaveBeenCalledOnce();
    expect(count).not.toHaveBeenCalled();
  });

  it('counts every comment of a post, replies included', async () => {
    const res = await ann.get(`/api/posts/${postId}/comments/count`);
    expect(res.body).toBe(TOTAL + 3);
    const none = await ann.get(`/api/posts/${new Types.ObjectId().toString()}/comments/count`);
    expect(none.body).toBe(0);
  });
});

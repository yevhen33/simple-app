import { Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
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
      titlePost: `post ${i}`,
      created: new Date(base - i * 1000)
    }))
  );
}

describe('posts', () => {
  beforeEach(() => insertPosts(TOTAL));

  it.each([
    [
      'get-date-posts',
      (limit?: string) => ann.post('/api/get-date-posts').field(limit ? { limit } : {})
    ],
    [
      'get-posts-id',
      (limit?: string) =>
        ann.post('/api/get-posts-id').field({ _id: annId, ...(limit ? { limit } : {}) })
    ],
    [
      'get-all-posts',
      (limit?: string) => ann.get('/api/get-all-posts').query(limit ? { limit } : {})
    ]
  ])('%s pages by default and caps the limit', async (_name, list) => {
    expect((await list()).body).toHaveLength(DEFAULT_PAGE_SIZE);
    expect((await list('1000000')).body).toHaveLength(MAX_PAGE_SIZE);
    expect((await list('3')).body).toHaveLength(3);
  });

  it('get-all-posts walks pages newest first', async () => {
    const page = (n: number) => ann.get('/api/get-all-posts').query({ page: n, limit: 25 });
    const titles = [...(await page(1)).body, ...(await page(2)).body, ...(await page(3)).body].map(
      (post: { titlePost: string }) => post.titlePost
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
    expect((await ann.get('/api/get-users-list')).body).toHaveLength(DEFAULT_PAGE_SIZE);
    expect((await ann.get('/api/get-users-list').query({ limit: 1000 })).body).toHaveLength(
      MAX_PAGE_SIZE
    );

    const last = await ann.get('/api/get-users-list').query({ page: 2, limit: MAX_PAGE_SIZE });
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
        commentID: parent._id.toString()
      }))
    );
  });

  it('pages top-level comments and sends only the replies of that page', async () => {
    const first = await ann.post('/api/get-comments-post').field('_id', postId);
    const topLevel = first.body.filter((c: { commentID?: string }) => !c.commentID);
    const replies = first.body.filter((c: { commentID?: string }) => c.commentID);

    expect(topLevel).toHaveLength(DEFAULT_PAGE_SIZE);
    expect(topLevel[0].content).toBe('comment 0');
    expect(replies.map((r: { content: string }) => r.content)).toEqual(['reply 0', 'reply 1']);

    const capped = await ann
      .post('/api/get-comments-post')
      .field({ _id: postId, limit: '1000', currentPage: '2' });
    const cappedTop = capped.body.filter((c: { commentID?: string }) => !c.commentID);
    expect(cappedTop).toHaveLength(TOTAL - MAX_PAGE_SIZE);
    expect(capped.body.at(-1).content).toBe('reply 2');
  });

  it('counts every comment of a post, replies included', async () => {
    const res = await ann.post('/api/get-count-comments').field('_id', postId);
    expect(res.body).toBe(TOTAL + 3);
    const none = await ann
      .post('/api/get-count-comments')
      .field('_id', new Types.ObjectId().toString());
    expect(none.body).toBe(0);
  });
});

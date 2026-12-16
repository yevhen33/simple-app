import { beforeEach, describe, expect, it } from 'vitest';
import { Comment } from './models/Comment.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();
let userId: string;
let postId: string;
let ann: Agent;

async function addComment(content: string, parentId?: string) {
  const req = ann.post(`/api/posts/${postId}/comments`).field('content', content);
  if (parentId) req.field('parentId', parentId);
  return (await req).body as { _id: string; author: { name: string }; parentId?: string };
}

beforeEach(async () => {
  const signedIn = await signUp(app);
  ann = signedIn.agent;
  userId = signedIn.user._id;
  const post = await ann.post('/api/posts').field('imageSrc', await placeUpload(app, 'p.png'));
  postId = post.body._id;
});

describe('comments API', () => {
  it('creates comments and replies with the author populated', async () => {
    const comment = await addComment('first!');
    const reply = await addComment('a reply', comment._id);

    expect(comment.author.name).toBe('Ann');
    expect(reply.parentId).toBe(comment._id);

    const list = await ann.get(`/api/posts/${postId}/comments`);
    expect(list.body).toHaveLength(2);
  });

  it('deleting a comment also deletes its replies', async () => {
    const comment = await addComment('parent');
    await addComment('child', comment._id);

    await ann.delete(`/api/comments/${comment._id}`);
    expect(await Comment.countDocuments()).toBe(0);
  });

  it('edits the content', async () => {
    const comment = await addComment('typo');
    const res = await ann.patch(`/api/comments/${comment._id}`).field('content', 'fixed');
    expect(res.body.content).toBe('fixed');
  });

  it('toggles a like on and off without duplicates', async () => {
    const comment = await addComment('like me');
    const like = () => ann.put(`/api/comments/${comment._id}/likes`);

    await like();
    expect((await like()).body).toEqual([userId]);

    const unlike = await ann.delete(`/api/comments/${comment._id}/likes`);
    expect(unlike.body).toEqual([]);
  });

  it('returns 404 for unknown API routes', async () => {
    const res = await ann.get('/api/nope');
    expect(res.status).toBe(404);
  });
});

describe('where a comment may point', () => {
  const MISSING_ID = '64b7f0000000000000000000';

  const post = ({ post: postId, ...fields }: Record<string, string>) => {
    const req = ann.post(`/api/posts/${postId}/comments`).field('content', 'hello there');
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    return req;
  };

  it('answers 404 for a post that does not exist', async () => {
    const res = await post({ post: MISSING_ID });
    expect(res.status).toBe(404);
    expect(await Comment.countDocuments()).toBe(0);
  });

  it('answers 404 for a malformed post id', async () => {
    expect((await post({ post: 'not-an-id' })).status).toBe(404);
  });

  it.each([
    ['missing', MISSING_ID],
    ['malformed', 'abc']
  ])('refuses a reply to a %s comment', async (_case, parentId) => {
    expect((await post({ post: postId, parentId })).status).toBe(400);
  });

  it('refuses a reply to a comment of another post', async () => {
    const other = await ann
      .post('/api/posts')
      .field('imageSrc', await placeUpload(app, 'other.png'));
    const elsewhere = await post({ post: other.body._id });

    const res = await post({ post: postId, parentId: elsewhere.body._id });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/another post/);
  });

  it('refuses a reply to a reply', async () => {
    const top = await addComment('top');
    const reply = await addComment('reply', top._id);
    expect((await post({ post: postId, parentId: reply._id })).status).toBe(400);
  });

  it('treats an empty parentId as a top-level comment', async () => {
    const res = await post({ post: postId, parentId: '' });
    expect(res.status).toBe(201);
    expect(res.body.parentId).toBeUndefined();
  });

  it('accepts the post id in upper case', async () => {
    const top = await addComment('top');
    const res = await post({ post: postId.toUpperCase(), parentId: top._id });
    expect(res.status).toBe(201);
  });
});

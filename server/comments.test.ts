import { beforeEach, describe, expect, it } from 'vitest';
import { Comment } from './models/Comment.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();
let userId: string;
let postId: string;
let ann: Agent;

async function addComment(content: string, commentID?: string) {
  const req = ann.post('/api/new-comment').field('content', content).field('post', postId);
  if (commentID) req.field('commentID', commentID);
  return (await req).body as { _id: string; author: { name: string }; commentID?: string };
}

beforeEach(async () => {
  const signedIn = await signUp(app);
  ann = signedIn.agent;
  userId = signedIn.user._id;
  const post = await ann.post('/api/new-post').field('imageSrc', await placeUpload(app, 'p.png'));
  postId = post.body._id;
});

describe('comments API', () => {
  it('creates comments and replies with the author populated', async () => {
    const comment = await addComment('first!');
    const reply = await addComment('a reply', comment._id);

    expect(comment.author.name).toBe('Ann');
    expect(reply.commentID).toBe(comment._id);

    const list = await ann.post('/api/get-comments-post').field('_id', postId);
    expect(list.body).toHaveLength(2);
  });

  it('deleting a comment also deletes its replies', async () => {
    const comment = await addComment('parent');
    await addComment('child', comment._id);

    await ann.delete('/api/delete-comment').field('_id', comment._id);
    expect(await Comment.countDocuments()).toBe(0);
  });

  it('edits the content', async () => {
    const comment = await addComment('typo');
    const res = await ann
      .post('/api/edit-comment')
      .field('_id', comment._id)
      .field('content', 'fixed');
    expect(res.body.content).toBe('fixed');
  });

  it('toggles a like on and off without duplicates', async () => {
    const comment = await addComment('like me');
    const like = () =>
      ann.post('/api/update-comment-likes').field('_id', comment._id).field('flag', 'false');

    await like();
    expect((await like()).body).toEqual([userId]);

    const unlike = await ann
      .post('/api/update-comment-likes')
      .field('_id', comment._id)
      .field('flag', 'true');
    expect(unlike.body).toEqual([]);
  });

  it('returns 404 for unknown API routes', async () => {
    const res = await ann.get('/api/nope');
    expect(res.status).toBe(404);
  });
});

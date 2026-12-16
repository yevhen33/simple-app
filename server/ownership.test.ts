import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Jimp } from 'jimp';
import { beforeEach, describe, expect, it } from 'vitest';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { placeUpload, registerUser, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

const ANN_PHOTO = 'user-ann.png';
const ANN_POST_IMAGE = 'user-ann-post.png';
const MISSING_ID = '64b7f0000000000000000000';

let ann: Agent;
let annId: string;
let bob: Agent;
let annPostId: string;
let annCommentId: string;

async function writePng(name: string): Promise<string> {
  const file = path.join(app.uploadsDir, name);
  await writeFile(
    file,
    await new Jimp({ width: 2, height: 2, color: 0xff0000ff }).getBuffer('image/png')
  );
  return file;
}

beforeEach(async () => {
  await placeUpload(app, ANN_PHOTO);
  await placeUpload(app, ANN_POST_IMAGE);
  ({
    agent: ann,
    user: { _id: annId }
  } = await signUp(app, { photo: ANN_PHOTO }));
  ({ agent: bob } = await signUp(app, { login: 'bob@example.com', name: 'Bob' }));
  annPostId = (await ann.post('/api/posts').field('imageSrc', ANN_POST_IMAGE)).body._id;
  annCommentId = (await ann.post(`/api/posts/${annPostId}/comments`).field('content', 'mine')).body
    ._id;
});

describe('profiles: only your own', () => {
  it("cannot change someone else's password", async () => {
    const res = await bob.patch(`/api/users/${annId}`).field('password', 'hacked123');
    expect(res.status).toBe(403);

    const login = await app.request
      .post('/api/session')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(login.body).toMatchObject({ name: 'Ann' });
  });

  it('cannot delete someone else', async () => {
    const res = await bob.delete(`/api/users/${annId}`);
    expect(res.status).toBe(403);
    expect(await User.exists({ _id: annId })).not.toBeNull();
  });

  it('deleting yourself also ends your session', async () => {
    expect((await ann.delete(`/api/users/${annId}`)).status).toBe(204);
    expect((await ann.get('/api/me')).status).toBe(401);
  });
});

describe('posts: only your own', () => {
  it("cannot edit or delete someone else's post", async () => {
    const edit = await bob.patch(`/api/posts/${annPostId}`).field('title', 'pwned');
    expect(edit.status).toBe(403);

    const remove = await bob.delete(`/api/posts/${annPostId}`);
    expect(remove.status).toBe(403);

    expect((await Post.findById(annPostId))?.title).not.toBe('pwned');
  });

  it('answers 404 for a post that does not exist', async () => {
    expect((await ann.patch(`/api/posts/${MISSING_ID}`)).status).toBe(404);
    expect((await ann.delete(`/api/posts/${MISSING_ID}`)).status).toBe(404);
  });

  it('the owner can still edit and delete', async () => {
    const edit = await ann.patch(`/api/posts/${annPostId}`).field('title', 'new');
    expect(edit.body.title).toBe('new');
    expect((await ann.delete(`/api/posts/${annPostId}`)).status).toBe(204);
  });
});

describe('comments: only your own', () => {
  it("cannot edit or delete someone else's comment", async () => {
    const edit = await bob.patch(`/api/comments/${annCommentId}`).field('content', 'pwned');
    expect(edit.status).toBe(403);

    const remove = await bob.delete(`/api/comments/${annCommentId}`);
    expect(remove.status).toBe(403);

    expect((await Comment.findById(annCommentId))?.content).toBe('mine');
  });

  it('answers 404 for a comment that does not exist', async () => {
    expect((await ann.patch(`/api/comments/${MISSING_ID}`).field('content', 'x')).status).toBe(404);
    expect((await ann.delete(`/api/comments/${MISSING_ID}`)).status).toBe(404);
  });

  it('deleting your comment removes its replies too', async () => {
    await bob
      .post(`/api/posts/${annPostId}/comments`)
      .field('content', 'reply')
      .field('parentId', annCommentId);

    expect((await ann.delete(`/api/comments/${annCommentId}`)).status).toBe(204);
    expect(await Comment.countDocuments()).toBe(0);
  });
});

describe('images: only your own', () => {
  it("cannot filter or delete someone else's photo or post image", async () => {
    const photo = await writePng(ANN_PHOTO);
    const postImage = await writePng(ANN_POST_IMAGE);

    for (const name of [ANN_PHOTO, ANN_POST_IMAGE]) {
      const filter = await bob.post(`/api/uploads/${name}/filters`).field('filter', 'invert');
      expect(filter.status).toBe(403);
      expect((await bob.delete(`/api/uploads/${name}`)).status).toBe(403);
    }
    expect(existsSync(photo)).toBe(true);
    expect(existsSync(postImage)).toBe(true);
  });

  it('can filter your own photo', async () => {
    await writePng(ANN_PHOTO);
    const res = await ann.post(`/api/uploads/${ANN_PHOTO}/filters`).field('filter', 'invert');
    expect(res.status).toBe(204);
  });

  it("cannot claim someone else's image by pointing a record at it", async () => {
    const newPost = await bob.post('/api/posts').field('imageSrc', ANN_POST_IMAGE);
    expect(newPost.status).toBe(403);

    await placeUpload(app, 'user-bob.png');
    const bobPostId = (await bob.post('/api/posts').field('imageSrc', 'user-bob.png')).body._id;
    const editPost = await bob.patch(`/api/posts/${bobPostId}`).field('imageSrc', ANN_PHOTO);
    expect(editPost.status).toBe(403);

    const bobId = (await bob.get('/api/me')).body._id;
    const changePhoto = await bob.patch(`/api/users/${bobId}`).field('photo', ANN_PHOTO);
    expect(changePhoto.status).toBe(403);

    const register = await app.request
      .post('/api/users')
      .field('login', 'eve@example.com')
      .field('name', 'Eve')
      .field('password', 'secret123')
      .field('photo', ANN_PHOTO);
    expect(register.status).toBe(403);
  });

  it('a different letter case or Unicode form does not make an image yours', async () => {
    const photo = await writePng(ANN_PHOTO);

    const shouted = await bob.post('/api/posts').field('imageSrc', ANN_PHOTO.toUpperCase());
    // Case-insensitive file systems find Ann's file (403: hers); case-sensitive ones find none (400)
    expect([400, 403]).toContain(shouted.status);
    const unicode = await bob.post('/api/posts').field('imageSrc', 'user-\u0430nn.png');
    expect(unicode.status).toBe(400);

    const remove = await bob.delete(`/api/uploads/${ANN_PHOTO.toUpperCase()}`);
    expect(remove.status).toBe(403);
    expect(existsSync(photo)).toBe(true);
  });

  it('keeps the image when an edit names the same file', async () => {
    const image = await writePng(ANN_POST_IMAGE);
    const res = await ann.patch(`/api/posts/${annPostId}`).field('imageSrc', ANN_POST_IMAGE);
    expect(res.status).toBe(200);
    expect(existsSync(image)).toBe(true);
  });

  it('can reuse an image you already own', async () => {
    const res = await ann.post('/api/posts').field('imageSrc', ANN_POST_IMAGE);
    expect(res.status).toBe(201);
  });

  it('registration with a fresh upload still works', async () => {
    await placeUpload(app, 'user-eve.png');
    const user = await registerUser(app.request, {
      login: 'eve@example.com',
      photo: 'user-eve.png'
    });
    expect(user).toMatchObject({ photo: 'user-eve.png' });
  });
});

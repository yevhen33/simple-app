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
  } = await signUp(app, { foto: ANN_PHOTO }));
  ({ agent: bob } = await signUp(app, { login: 'bob@example.com', name: 'Bob' }));
  annPostId = (await ann.post('/api/new-post').field('imageSrc', ANN_POST_IMAGE)).body._id;
  annCommentId = (
    await ann.post('/api/new-comment').field('content', 'mine').field('post', annPostId)
  ).body._id;
});

describe('profiles: only your own', () => {
  it("cannot change someone else's password", async () => {
    const res = await bob
      .post('/api/change-user')
      .field('_id', annId)
      .field('password', 'hacked123');
    expect(res.status).toBe(403);

    const login = await app.request
      .post('/api/get-user')
      .field('login', 'ann@example.com')
      .field('password', 'secret123');
    expect(login.body).toMatchObject({ name: 'Ann' });
  });

  it('cannot delete someone else', async () => {
    const res = await bob.delete('/api/delete-user').field('_id', annId);
    expect(res.status).toBe(403);
    expect(await User.exists({ _id: annId })).not.toBeNull();
  });

  it('deleting yourself also ends your session', async () => {
    expect((await ann.delete('/api/delete-user').field('_id', annId)).status).toBe(200);
    expect((await ann.get('/api/me')).status).toBe(401);
  });
});

describe('posts: only your own', () => {
  it("cannot edit or delete someone else's post", async () => {
    const edit = await bob
      .post('/api/edit-post')
      .field('_id', annPostId)
      .field('titlePost', 'pwned');
    expect(edit.status).toBe(403);

    const remove = await bob.delete('/api/delete-post').field('_id', annPostId);
    expect(remove.status).toBe(403);

    expect((await Post.findById(annPostId))?.titlePost).not.toBe('pwned');
  });

  it('answers 404 for a post that does not exist', async () => {
    expect((await ann.post('/api/edit-post').field('_id', MISSING_ID)).status).toBe(404);
    expect((await ann.delete('/api/delete-post').field('_id', MISSING_ID)).status).toBe(404);
  });

  it('the owner can still edit and delete', async () => {
    const edit = await ann.post('/api/edit-post').field('_id', annPostId).field('titlePost', 'new');
    expect(edit.body.titlePost).toBe('new');
    expect((await ann.delete('/api/delete-post').field('_id', annPostId)).status).toBe(200);
  });
});

describe('comments: only your own', () => {
  it("cannot edit or delete someone else's comment", async () => {
    const edit = await bob
      .post('/api/edit-comment')
      .field('_id', annCommentId)
      .field('content', 'pwned');
    expect(edit.status).toBe(403);

    const remove = await bob.delete('/api/delete-comment').field('_id', annCommentId);
    expect(remove.status).toBe(403);

    expect((await Comment.findById(annCommentId))?.content).toBe('mine');
  });

  it('answers 404 for a comment that does not exist', async () => {
    expect(
      (await ann.post('/api/edit-comment').field('_id', MISSING_ID).field('content', 'x')).status
    ).toBe(404);
    expect((await ann.delete('/api/delete-comment').field('_id', MISSING_ID)).status).toBe(404);
  });

  it('deleting your comment removes its replies too', async () => {
    await bob
      .post('/api/new-comment')
      .field('content', 'reply')
      .field('post', annPostId)
      .field('commentID', annCommentId);

    expect((await ann.delete('/api/delete-comment').field('_id', annCommentId)).status).toBe(200);
    expect(await Comment.countDocuments()).toBe(0);
  });
});

describe('images: only your own', () => {
  it("cannot filter or delete someone else's photo or post image", async () => {
    const photo = await writePng(ANN_PHOTO);
    const postImage = await writePng(ANN_POST_IMAGE);

    for (const name of [ANN_PHOTO, ANN_POST_IMAGE]) {
      const filter = await bob
        .post('/api/img-filter-add')
        .field('imgSrc', name)
        .field('imgFilter', 'invert');
      expect(filter.status).toBe(403);
      expect((await bob.delete('/api/delete-img').field('img', name)).status).toBe(403);
    }
    expect(existsSync(photo)).toBe(true);
    expect(existsSync(postImage)).toBe(true);
  });

  it('can filter your own photo', async () => {
    await writePng(ANN_PHOTO);
    const res = await ann
      .post('/api/img-filter-add')
      .field('imgSrc', ANN_PHOTO)
      .field('imgFilter', 'invert');
    expect(res.status).toBe(200);
  });

  it("cannot claim someone else's image by pointing a record at it", async () => {
    const newPost = await bob.post('/api/new-post').field('imageSrc', ANN_POST_IMAGE);
    expect(newPost.status).toBe(403);

    await placeUpload(app, 'user-bob.png');
    const bobPostId = (await bob.post('/api/new-post').field('imageSrc', 'user-bob.png')).body._id;
    const editPost = await bob
      .post('/api/edit-post')
      .field('_id', bobPostId)
      .field('imageSrc', ANN_PHOTO);
    expect(editPost.status).toBe(403);

    const bobId = (await bob.get('/api/me')).body._id;
    const changePhoto = await bob
      .post('/api/change-user')
      .field('_id', bobId)
      .field('foto', ANN_PHOTO);
    expect(changePhoto.status).toBe(403);

    const register = await app.request
      .post('/api/new-user')
      .field('login', 'eve@example.com')
      .field('name', 'Eve')
      .field('password', 'secret123')
      .field('foto', ANN_PHOTO);
    expect(register.status).toBe(403);
  });

  it('a different letter case or Unicode form does not make an image yours', async () => {
    const photo = await writePng(ANN_PHOTO);

    const shouted = await bob.post('/api/new-post').field('imageSrc', ANN_PHOTO.toUpperCase());
    // Case-insensitive file systems find Ann's file (403: hers); case-sensitive ones find none (400)
    expect([400, 403]).toContain(shouted.status);
    const unicode = await bob.post('/api/new-post').field('imageSrc', 'user-\u0430nn.png');
    expect(unicode.status).toBe(400);

    const remove = await bob.delete('/api/delete-img').field('img', ANN_PHOTO.toUpperCase());
    expect(remove.status).toBe(403);
    expect(existsSync(photo)).toBe(true);
  });

  it('keeps the image when an edit names the same file another way', async () => {
    const image = await writePng(ANN_POST_IMAGE);
    const res = await ann
      .post('/api/edit-post')
      .field('_id', annPostId)
      .field('imageSrc', `uploads/${ANN_POST_IMAGE}`);
    expect(res.status).toBe(200);
    expect(existsSync(image)).toBe(true);
  });

  it('can reuse an image you already own', async () => {
    const res = await ann.post('/api/new-post').field('imageSrc', ANN_POST_IMAGE);
    expect(res.status).toBe(201);
  });

  it('registration with a fresh upload still works', async () => {
    await placeUpload(app, 'user-eve.png');
    const user = await registerUser(app.request, {
      login: 'eve@example.com',
      foto: 'user-eve.png'
    });
    expect(user).toMatchObject({ foto: 'user-eve.png' });
  });
});

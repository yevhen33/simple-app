import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Jimp } from 'jimp';
import pino from 'pino';
import { beforeEach, describe, expect, it } from 'vitest';
import { removeOrphanUploads } from './lib/orphanUploads.ts';
import { originalsDir } from './lib/uploads.ts';
import { renameFields } from './migrations/renameFields.ts';
import { stripUploadsPrefix } from './migrations/stripUploadsPrefix.ts';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

async function writePng(name: string): Promise<Buffer> {
  const image = new Jimp({ width: 4, height: 4, color: 0xcc3366ff });
  const buffer = await image.getBuffer('image/png');
  await writeFile(path.join(app.uploadsDir, name), buffer);
  return buffer;
}

describe('filters keep the original', () => {
  const NAME = 'user-keep.png';
  let ann: Agent;
  let original: Buffer;
  const file = () => path.join(app.uploadsDir, NAME);
  const kept = () => path.join(originalsDir(app.uploadsDir), NAME);

  beforeEach(async () => {
    await rm(originalsDir(app.uploadsDir), { recursive: true, force: true });
    original = await writePng(NAME);
    ({ agent: ann } = await signUp(app, { photo: NAME }));
  });

  it('stacks filters and restores the uploaded image', async () => {
    expect((await ann.post(`/api/uploads/${NAME}/filters`).send({ filter: 'invert' })).status).toBe(
      204
    );
    const once = await readFile(file());
    await ann.post(`/api/uploads/${NAME}/filters`).send({ filter: 'grayscale' });
    expect((await readFile(file())).equals(once)).toBe(false);
    expect((await readFile(kept())).equals(original)).toBe(true);

    expect((await ann.delete(`/api/uploads/${NAME}/filters`)).status).toBe(204);
    expect((await readFile(file())).equals(original)).toBe(true);
    expect(existsSync(kept())).toBe(false);
  });

  it('answers 409 when there is nothing to restore', async () => {
    expect((await ann.delete(`/api/uploads/${NAME}/filters`)).status).toBe(409);
  });

  it('does not serve the kept original', async () => {
    await ann.post(`/api/uploads/${NAME}/filters`).send({ filter: 'invert' });
    expect((await app.request.get(`/.originals/${NAME}`)).status).toBe(404);
  });

  it('deleting the image deletes its original too', async () => {
    await ann.post(`/api/uploads/${NAME}/filters`).send({ filter: 'invert' });
    expect((await ann.delete(`/api/uploads/${NAME}`)).status).toBe(204);
    expect(existsSync(kept())).toBe(false);
  });

  it('the orphan cleanup removes originals along with their image', async () => {
    await ann.post(`/api/uploads/${NAME}/filters`).send({ filter: 'invert' });
    await User.updateMany({}, { photo: '' });
    await removeOrphanUploads(app.uploadsDir, { maxAgeMs: 0 });
    expect(existsSync(file())).toBe(false);
    expect(existsSync(kept())).toBe(false);
  });
});

describe('REST contract', () => {
  let ann: Agent;
  let annId: string;
  let bob: Agent;

  beforeEach(async () => {
    const signedUp = await signUp(app);
    ann = signedUp.agent;
    annId = signedUp.user._id;
    ({ agent: bob } = await signUp(app, { login: 'bob@example.com', name: 'Bob' }));
  });

  it('accepts JSON bodies', async () => {
    const res = await ann
      .post('/api/posts')
      .send({ title: 'json', imageSrc: await placeUpload(app, 'json.png') });
    expect(res.status).toBe(201);
    const edit = await ann.patch(`/api/posts/${res.body._id}`).send({ title: 'edited' });
    expect(edit.body.title).toBe('edited');
  });

  it('filters and counts posts by author and orders them', async () => {
    const first = await ann.post('/api/posts').send({ imageSrc: await placeUpload(app, 'a.png') });
    await bob.post('/api/posts').send({ imageSrc: await placeUpload(app, 'b.png') });

    expect((await ann.get('/api/posts/count')).body).toBe(2);
    expect((await ann.get('/api/posts/count').query({ author: annId })).body).toBe(1);
    const mine = await ann.get('/api/posts').query({ author: annId });
    expect(mine.body.map((p: { _id: string }) => p._id)).toEqual([first.body._id]);
    const oldest = await ann.get('/api/posts').query({ order: 'oldest' });
    expect(oldest.body[0]._id).toBe(first.body._id);
  });

  it('likes are idempotent: PUT twice is one like, DELETE twice is none', async () => {
    const post = await ann.post('/api/posts').send({ imageSrc: await placeUpload(app, 'l.png') });
    const likes = `/api/posts/${post.body._id}/likes`;
    await bob.put(likes);
    expect((await bob.put(likes)).body.likes).toHaveLength(1);
    await bob.delete(likes);
    expect((await bob.delete(likes)).body.likes).toEqual([]);
  });

  it('answers 404 for a missing post, comment or user', async () => {
    const missing = '64b7f0000000000000000000';
    for (const url of [
      `/api/posts/${missing}`,
      `/api/comments/${missing}`,
      `/api/users/${missing}`
    ]) {
      expect((await ann.get(url)).status).toBe(404);
    }
  });

  it('a wrong login is 401 and sets no session', async () => {
    const res = await app.request
      .post('/api/session')
      .send({ login: 'ann@example.com', password: 'wrong-pass' });
    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('stripUploadsPrefix migration', () => {
  it('rewrites "uploads/<file>" to the bare name, once', async () => {
    const userId = (await signUp(app)).user._id;
    await User.collection.updateOne({}, { $set: { photo: 'uploads/user-a.png' } });
    await Post.collection.insertOne({ user: userId, imageSrc: 'uploads/post-a.png' });
    await Post.collection.insertOne({ user: userId, imageSrc: 'post-b.png' });

    const log = pino({ level: 'silent' });
    await stripUploadsPrefix(log);
    await stripUploadsPrefix(log);

    expect((await User.findById(userId))?.photo).toBe('user-a.png');
    expect(
      (await Post.find({}, { imageSrc: 1 }).sort({ imageSrc: 1 })).map(p => p.imageSrc)
    ).toEqual(['post-a.png', 'post-b.png']);
  });
});

describe('renameFields migration', () => {
  it('moves values stored under the old names, once, and drops the old index', async () => {
    const log = pino({ level: 'silent' });
    const { insertedId: userId } = await User.collection.insertOne({
      login: 'old@example.com',
      name: 'Old',
      password: 'x',
      foto: 'user-old.png'
    });
    const { insertedId: postId } = await Post.collection.insertOne({
      user: userId,
      imageSrc: 'p.png',
      titlePost: 'Title',
      descriptionPost: 'Text'
    });
    await Comment.collection.insertOne({ content: 'reply', post: postId, commentID: 'abc' });
    await Comment.collection.createIndex({ commentID: 1 });

    await renameFields(log);
    await renameFields(log);

    expect(await User.collection.findOne({ _id: userId })).toMatchObject({ photo: 'user-old.png' });
    const post = await Post.collection.findOne({ _id: postId });
    expect(post).toMatchObject({ title: 'Title', description: 'Text' });
    expect(post).not.toHaveProperty('titlePost');
    expect(await Comment.collection.findOne({})).toMatchObject({ parentId: 'abc' });
    expect(await Comment.collection.indexExists('commentID_1')).toBe(false);
  });

  it('runs on an empty database', async () => {
    await expect(renameFields(pino({ level: 'silent' }))).resolves.toBeUndefined();
  });
});

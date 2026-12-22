import { existsSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

// Every one of these would make each viewer's browser contact a third party, or run script
const NOT_OUR_UPLOADS = [
  'https://evil.example/pixel.png',
  '//evil.example/pixel.png',
  'javascript:alert(1)',
  'data:image/png;base64,iVBORw0KGgo=',
  'user-missing.png',
  '../package.json'
];

let ann: Agent;
let annId: string;
let postId: string;

beforeEach(async () => {
  const signedIn = await signUp(app);
  ann = signedIn.agent;
  annId = signedIn.user._id;
  const post = await ann
    .post('/api/posts')
    .field('imageSrc', await placeUpload(app, 'user-post.png'));
  postId = post.body._id;
});

describe('image fields accept only files uploaded here', () => {
  it.each(NOT_OUR_UPLOADS)('new-user refuses photo %s', async photo => {
    const res = await app.request
      .post('/api/users')
      .field('login', 'eve@example.com')
      .field('name', 'Eve')
      .field('password', 'secret123')
      .field('photo', photo);
    expect(res.status).toBe(400);
  });

  it.each(NOT_OUR_UPLOADS)('change-user refuses photo %s', async photo => {
    const res = await ann.patch(`/api/users/${annId}`).field('photo', photo);
    expect(res.status).toBe(400);
    expect((await ann.get('/api/me')).body.photo).toBe('');
  });

  it.each(NOT_OUR_UPLOADS)('new-post refuses imageSrc %s', async imageSrc => {
    const res = await ann.post('/api/posts').field('imageSrc', imageSrc);
    expect(res.status).toBe(400);
  });

  it.each(NOT_OUR_UPLOADS)('edit-post refuses imageSrc %s', async imageSrc => {
    const res = await ann.patch(`/api/posts/${postId}`).field('imageSrc', imageSrc);
    expect(res.status).toBe(400);
    const post = await ann.get(`/api/posts/${postId}`);
    expect(post.body.imageSrc).toBe('user-post.png');
  });

  it('still allows registering without a photo', async () => {
    const res = await app.request
      .post('/api/users')
      .field('login', 'eve@example.com')
      .field('name', 'Eve')
      .field('password', 'secret123')
      .field('photo', '');
    expect(res.status).toBe(201);
  });

  it('accepts an upload by its bare name only', async () => {
    const name = await placeUpload(app, 'user-new.png');
    expect((await ann.post('/api/posts').field('imageSrc', name)).status).toBe(201);
    // Stored names lost the old "uploads/" prefix in a start-up migration
    const prefixed = await ann
      .patch(`/api/users/${annId}`)
      .field('photo', `uploads/${await placeUpload(app, 'user-photo.png')}`);
    expect(prefixed.status).toBe(400);
  });
});

describe('an image used in several places', () => {
  const stored = (name: string) => existsSync(path.join(app.uploadsDir, name));

  it('stays until the last post with it is deleted', async () => {
    const second = await ann.post('/api/posts').send({ imageSrc: 'user-post.png' });

    await ann.delete(`/api/posts/${postId}`);
    expect(stored('user-post.png')).toBe(true);

    await ann.delete(`/api/posts/${second.body._id}`);
    expect(stored('user-post.png')).toBe(false);
  });

  it('stays when one of the posts gets another image', async () => {
    await ann.post('/api/posts').send({ imageSrc: 'user-post.png' });
    const imageSrc = await placeUpload(app, 'user-other.png');

    expect((await ann.patch(`/api/posts/${postId}`).send({ imageSrc })).status).toBe(200);

    expect(stored('user-post.png')).toBe(true);
  });

  it('stays when the profile photo changes but a post still shows it', async () => {
    await ann.patch(`/api/users/${annId}`).send({ photo: 'user-post.png' });
    const photo = await placeUpload(app, 'user-face.png');

    expect((await ann.patch(`/api/users/${annId}`).send({ photo })).status).toBe(200);
    expect(stored('user-post.png')).toBe(true);

    // Nothing else uses this one
    await ann.patch(`/api/users/${annId}`).send({ photo: 'user-post.png' });
    expect(stored('user-face.png')).toBe(false);
  });

  it('is removed with the account', async () => {
    await ann.patch(`/api/users/${annId}`).send({ photo: 'user-post.png' });
    expect((await ann.delete(`/api/users/${annId}`)).status).toBe(204);
    expect(stored('user-post.png')).toBe(false);
  });
});

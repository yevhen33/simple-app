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

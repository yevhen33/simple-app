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
    .post('/api/new-post')
    .field('imageSrc', await placeUpload(app, 'user-post.png'));
  postId = post.body._id;
});

describe('image fields accept only files uploaded here', () => {
  it.each(NOT_OUR_UPLOADS)('new-user refuses foto %s', async foto => {
    const res = await app.request
      .post('/api/new-user')
      .field('login', 'eve@example.com')
      .field('name', 'Eve')
      .field('password', 'secret123')
      .field('foto', foto);
    expect(res.status).toBe(400);
  });

  it.each(NOT_OUR_UPLOADS)('change-user refuses foto %s', async foto => {
    const res = await ann.post('/api/change-user').field('_id', annId).field('foto', foto);
    expect(res.status).toBe(400);
    expect((await ann.get('/api/me')).body.foto).toBe('');
  });

  it.each(NOT_OUR_UPLOADS)('new-post refuses imageSrc %s', async imageSrc => {
    const res = await ann.post('/api/new-post').field('imageSrc', imageSrc);
    expect(res.status).toBe(400);
  });

  it.each(NOT_OUR_UPLOADS)('edit-post refuses imageSrc %s', async imageSrc => {
    const res = await ann.post('/api/edit-post').field('_id', postId).field('imageSrc', imageSrc);
    expect(res.status).toBe(400);
    const post = await ann.post('/api/get-post').field('_id', postId);
    expect(post.body.imageSrc).toBe('user-post.png');
  });

  it('still allows registering without a photo', async () => {
    const res = await app.request
      .post('/api/new-user')
      .field('login', 'eve@example.com')
      .field('name', 'Eve')
      .field('password', 'secret123')
      .field('foto', '');
    expect(res.status).toBe(201);
  });

  it('accepts an upload by its bare name or with the old "uploads/" prefix', async () => {
    const name = await placeUpload(app, 'user-new.png');
    expect((await ann.post('/api/new-post').field('imageSrc', name)).status).toBe(201);
    const prefixed = await ann
      .post('/api/change-user')
      .field('_id', annId)
      .field('foto', `uploads/${await placeUpload(app, 'user-photo.png')}`);
    expect(prefixed.status).toBe(200);
  });
});

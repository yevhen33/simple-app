import { beforeEach, describe, expect, it } from 'vitest';
import { isValidBirthDate, LIMITS } from './lib/limits.ts';
import { placeUpload, setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();

const long = (length: number) => 'x'.repeat(length);

function register(fields: Record<string, string>) {
  const req = app.request.post('/api/new-user');
  const all = { login: 'eve@example.com', name: 'Eve', password: 'secret123', ...fields };
  for (const [key, value] of Object.entries(all)) req.field(key, value);
  return req;
}

describe('sign-up', () => {
  it.each(['eve', 'eve@', 'eve@example', 'eve example@x.com'])('refuses login %s', async login => {
    const res = await register({ login });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/email/);
  });

  it('refuses a password shorter than 8 characters', async () => {
    const res = await register({ password: 'seven77' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at least 8/);
  });

  it('refuses a password over 72 bytes, counting multi-byte letters', async () => {
    // 37 Cyrillic letters are 37 characters but 74 bytes
    const res = await register({ password: 'я'.repeat(37) });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most 72 bytes/);
  });

  it('accepts passwords at both limits', async () => {
    expect((await register({ password: 'eight888' })).status).toBe(201);
    expect((await register({ login: 'max@example.com', password: long(72) })).status).toBe(201);
  });

  it.each(['other', 'MALE', ' '])('refuses gender %j', async gender => {
    expect((await register({ gender })).status).toBe(400);
  });

  it.each(['12.03.1990', '1990-02-30', '2999-01-01', '1800-01-01', 'yesterday'])(
    'refuses date %s',
    async date => {
      expect((await register({ date })).status).toBe(400);
    }
  );

  it('accepts a valid gender and date, or neither', async () => {
    expect((await register({ gender: 'female', date: '1990-03-12' })).status).toBe(201);
    expect((await register({ login: 'none@example.com', gender: '', date: '' })).status).toBe(201);
  });

  it(`refuses a name over ${LIMITS.name} characters`, async () => {
    expect((await register({ name: long(LIMITS.name + 1) })).status).toBe(400);
  });
});

describe('profile change', () => {
  let ann: Agent;
  let annId: string;

  beforeEach(async () => {
    const signedIn = await signUp(app);
    ann = signedIn.agent;
    annId = signedIn.user._id;
  });

  it('applies the new-password rules', async () => {
    const change = (password: string) =>
      ann
        .post('/api/change-user')
        .field('_id', annId)
        .field('currentPassword', 'secret123')
        .field('password', password);
    expect((await change('short')).status).toBe(400);
    expect((await change(long(73))).status).toBe(400);
    expect((await change('brand-new-pass')).status).toBe(200);
  });

  it('refuses an invalid gender or date', async () => {
    const gender = await ann.post('/api/change-user').field('_id', annId).field('gender', 'x');
    expect(gender.status).toBe(400);
    const date = await ann.post('/api/change-user').field('_id', annId).field('date', '1990-13-01');
    expect(date.status).toBe(400);
  });
});

describe('posts and comments', () => {
  let ann: Agent;
  let postId: string;

  beforeEach(async () => {
    ({ agent: ann } = await signUp(app));
    const post = await ann
      .post('/api/new-post')
      .field('imageSrc', await placeUpload(app, 'user-post.png'));
    postId = post.body._id;
  });

  it.each([
    ['titlePost', LIMITS.titlePost],
    ['descriptionPost', LIMITS.descriptionPost]
  ])('limits %s to %i characters on create and edit', async (field, max) => {
    const image = await placeUpload(app, 'user-other.png');
    const tooLong = await ann
      .post('/api/new-post')
      .field('imageSrc', image)
      .field(field, long(max + 1));
    expect(tooLong.status).toBe(400);
    const atLimit = await ann
      .post('/api/new-post')
      .field('imageSrc', image)
      .field(field, long(max));
    expect(atLimit.status).toBe(201);

    const edit = await ann
      .post('/api/edit-post')
      .field('_id', postId)
      .field(field, long(max + 1));
    expect(edit.status).toBe(400);
  });

  it(`limits comments to ${LIMITS.comment} characters on create and edit`, async () => {
    const create = (content: string) =>
      ann.post('/api/new-comment').field('post', postId).field('content', content);
    expect((await create(long(LIMITS.comment + 1))).status).toBe(400);
    const ok = await create(long(LIMITS.comment));
    expect(ok.status).toBe(201);

    const edit = await ann
      .post('/api/edit-comment')
      .field('_id', ok.body._id)
      .field('content', long(LIMITS.comment + 1));
    expect(edit.status).toBe(400);
  });
});

describe('isValidBirthDate', () => {
  it('accepts empty and real past days only', () => {
    expect(isValidBirthDate('')).toBe(true);
    expect(isValidBirthDate('2000-02-29')).toBe(true);
    expect(isValidBirthDate('2001-02-29')).toBe(false);
    expect(isValidBirthDate('1990-1-1')).toBe(false);
  });
});

import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { imageSize } from 'image-size';
import { Jimp } from 'jimp';
import { describe, expect, it } from 'vitest';
import { imageFilters, isImageFilterName } from './imageFilters.ts';
import { resolveUpload } from './lib/uploads.ts';
import { setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

const WEBP_BASE64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAQAAAA8Q87//8x8OMqL/AQA=';

async function pngBuffer(width = 4, height = 4): Promise<Buffer> {
  return new Jimp({ width, height, color: 0xff0000ff }).getBuffer('image/png');
}

/** A tiny PNG whose header claims 30000×30000 pixels: decoding it would need gigabytes. */
async function decompressionBomb(): Promise<Buffer> {
  const png = await pngBuffer();
  // IHDR width and height live at bytes 16–23
  png.writeUInt32BE(30_000, 16);
  png.writeUInt32BE(30_000, 20);
  return png;
}

describe('resolveUpload', () => {
  it('keeps plain file names inside the uploads folder', () => {
    expect(resolveUpload('/srv/uploads', 'user-1.png')).toBe(
      path.join('/srv/uploads', 'user-1.png')
    );
  });

  it.each([
    'uploads/user-1.png',
    '../server/app.ts',
    '/etc/passwd',
    'a/b.png',
    '..\\x.png',
    '.env',
    '',
    42
  ])('rejects %s', name => {
    expect(resolveUpload('/srv/uploads', name)).toBeNull();
  });
});

describe('image filters', () => {
  it('only accepts known filter names', () => {
    expect(isImageFilterName('sepia')).toBe(true);
    expect(isImageFilterName('constructor')).toBe(false);
    expect(isImageFilterName('__proto__')).toBe(false);
  });

  it.each(Object.keys(imageFilters))('%s runs on an image', async name => {
    const image = await Jimp.read(await pngBuffer());
    expect(() => imageFilters[name as keyof typeof imageFilters](image)).not.toThrow();
  });
});

describe('image endpoints', () => {
  it('uploads an image under a generated name', async () => {
    const res = await app.request.post('/api/uploads').attach('image', await pngBuffer(), {
      filename: '../../evil name.png',
      contentType: 'image/png'
    });

    expect(res.status).toBe(201);
    expect(res.body.name).toMatch(/^user-\d+-[0-9a-f]+\.png$/);
    expect(existsSync(path.join(app.uploadsDir, res.body.name))).toBe(true);
  });

  it('refuses non-image uploads', async () => {
    const res = await app.request
      .post('/api/uploads')
      .attach('image', Buffer.from('<script>'), { filename: 'x.html', contentType: 'text/html' });
    expect(res.status).toBe(400);
  });

  it('applies a filter in place', async () => {
    const file = path.join(app.uploadsDir, 'user-filter.png');
    const original = await pngBuffer();
    await writeFile(file, original);
    const { agent } = await signUp(app);
    await agent.post('/api/posts').field('imageSrc', 'user-filter.png');

    const res = await agent.post(`/api/uploads/user-filter.png/filters`).field('filter', 'invert');

    expect(res.status).toBe(204);
    expect((await readFile(file)).equals(original)).toBe(false);
  });

  it.each(Object.keys(imageFilters))(
    'applies %s to a WebP image and keeps the format',
    async filter => {
      const file = path.join(app.uploadsDir, `user-${filter}.webp`);
      // 2×1 pixels, red and blue: every filter, the mirror too, changes something
      const original = Buffer.from(WEBP_BASE64, 'base64');
      await writeFile(file, original);
      const { agent } = await signUp(app);
      await agent.post('/api/posts').send({ imageSrc: `user-${filter}.webp` });

      const res = await agent.post(`/api/uploads/user-${filter}.webp/filters`).send({ filter });

      expect(res.status).toBe(204);
      const changed = await readFile(file);
      expect(changed.equals(original)).toBe(false);
      expect(imageSize(changed)).toMatchObject({ type: 'webp', width: 2, height: 1 });
    }
  );

  it('refuses unknown filters and paths outside uploads', async () => {
    const { agent } = await signUp(app);
    const unknown = await agent
      .post(`/api/uploads/user-filter.png/filters`)
      .field('filter', 'constructor');
    expect(unknown.status).toBe(400);

    const traversal = await agent
      .post(`/api/uploads/${encodeURIComponent('../package.json')}/filters`)
      .field('filter', 'invert');
    expect(traversal.status).toBe(404);
  });

  it('deletes your photo, clears it from the profile, and only inside uploads', async () => {
    await writeFile(path.join(app.uploadsDir, 'user-del.png'), 'x');
    const { agent } = await signUp(app, { photo: 'user-del.png' });
    const ok = await agent.delete(`/api/uploads/user-del.png`);
    expect(ok.status).toBe(204);
    expect(existsSync(path.join(app.uploadsDir, 'user-del.png'))).toBe(false);
    expect((await agent.get('/api/me')).body.photo).toBe('');

    const traversal = await agent.delete(`/api/uploads/../package.json`);
    expect(traversal.status).toBe(404);
  });

  it('refuses to delete the image of a post', async () => {
    const { agent } = await signUp(app);
    await writeFile(path.join(app.uploadsDir, 'user-post-img.png'), 'x');
    await agent.post('/api/posts').field('imageSrc', 'user-post-img.png');

    const res = await agent.delete(`/api/uploads/user-post-img.png`);

    expect(res.status).toBe(409);
    expect(existsSync(path.join(app.uploadsDir, 'user-post-img.png'))).toBe(true);
  });

  it.each([
    ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', 'image/png'],
    ['a GIF', 'GIF89a\x01\x00\x01\x00\x00\x00\x00', 'image/png']
  ])('refuses %s uploaded as PNG', async (_name, content, contentType) => {
    const res = await app.request
      .post('/api/uploads')
      .attach('image', Buffer.from(content, 'latin1'), { filename: 'x.png', contentType });
    expect(res.status).toBe(400);
  });

  it('refuses a real PNG declared as JPEG', async () => {
    const res = await app.request
      .post('/api/uploads')
      .attach('image', await pngBuffer(), { filename: 'x.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/does not match/);
  });

  it('refuses uploads with huge dimensions and keeps no file', async () => {
    const before = await readdir(app.uploadsDir);
    const res = await app.request.post('/api/uploads').attach('image', await decompressionBomb(), {
      filename: 'bomb.png',
      contentType: 'image/png'
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most 4000/);
    expect(await readdir(app.uploadsDir)).toEqual(before);
  });

  it('refuses uploads that are not really images', async () => {
    const res = await app.request
      .post('/api/uploads')
      .attach('image', Buffer.from('not an image'), {
        filename: 'x.png',
        contentType: 'image/png'
      });
    expect(res.status).toBe(400);
  });

  it('refuses to filter an image with huge dimensions', async () => {
    const file = path.join(app.uploadsDir, 'user-bomb.png');
    const bomb = await decompressionBomb();
    await writeFile(file, bomb);
    const { agent } = await signUp(app);
    await agent.post('/api/posts').field('imageSrc', 'user-bomb.png');

    const res = await agent.post(`/api/uploads/user-bomb.png/filters`).field('filter', 'blur');

    expect(res.status).toBe(400);
    expect((await readFile(file)).equals(bomb)).toBe(true);
    expect((await agent.get('/api/me')).status).toBe(200);
  });

  it('keeps answering other requests while a filter runs', async () => {
    const file = path.join(app.uploadsDir, 'user-big.png');
    await writeFile(file, await pngBuffer(1500, 1500));
    const { agent } = await signUp(app);
    await agent.post('/api/posts').field('imageSrc', 'user-big.png');

    const finished: string[] = [];
    const filter = agent
      .post(`/api/uploads/user-big.png/filters`)
      .field('filter', 'blur')
      .then(res => {
        finished.push('filter');
        return res;
      });
    // Give the filter request a head start so it is already being processed
    await new Promise(resolve => setTimeout(resolve, 50));
    const me = await agent.get('/api/me');
    finished.push('me');

    expect(me.status).toBe(200);
    expect((await filter).status).toBe(204);
    expect(finished).toEqual(['me', 'filter']);
  });
});

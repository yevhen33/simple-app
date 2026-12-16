import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Jimp } from 'jimp';
import { describe, expect, it } from 'vitest';
import { imageFilters, isImageFilterName } from './imageFilters.ts';
import { resolveUpload } from './lib/uploads.ts';
import { setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

async function pngBuffer(): Promise<Buffer> {
  return new Jimp({ width: 4, height: 4, color: 0xff0000ff }).getBuffer('image/png');
}

describe('resolveUpload', () => {
  it('keeps plain file names inside the uploads folder', () => {
    expect(resolveUpload('/srv/uploads', 'user-1.png')).toBe(
      path.join('/srv/uploads', 'user-1.png')
    );
    expect(resolveUpload('/srv/uploads', 'uploads/user-1.png')).toBe(
      path.join('/srv/uploads', 'user-1.png')
    );
  });

  it.each(['../server/app.ts', '/etc/passwd', 'a/b.png', '..\\x.png', '.env', '', 42])(
    'rejects %s',
    name => {
      expect(resolveUpload('/srv/uploads', name)).toBeNull();
    }
  );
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
    const res = await app.request.post('/api/upload-img').attach('foto', await pngBuffer(), {
      filename: '../../evil name.png',
      contentType: 'image/png'
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatch(/^user-\d+-[0-9a-f]+\.png$/);
    expect(existsSync(path.join(app.uploadsDir, res.body))).toBe(true);
  });

  it('refuses non-image uploads', async () => {
    const res = await app.request
      .post('/api/upload-img')
      .attach('foto', Buffer.from('<script>'), { filename: 'x.html', contentType: 'text/html' });
    expect(res.status).toBe(400);
  });

  it('applies a filter in place', async () => {
    const file = path.join(app.uploadsDir, 'user-filter.png');
    const original = await pngBuffer();
    await writeFile(file, original);
    const { agent } = await signUp(app);
    await agent.post('/api/new-post').field('imageSrc', 'user-filter.png');

    const res = await agent
      .post('/api/img-filter-add')
      .field('imgSrc', 'user-filter.png')
      .field('imgFilter', 'invert');

    expect(res.status).toBe(200);
    expect((await readFile(file)).equals(original)).toBe(false);
  });

  it('refuses unknown filters and paths outside uploads', async () => {
    const { agent } = await signUp(app);
    const unknown = await agent
      .post('/api/img-filter-add')
      .field('imgSrc', 'user-filter.png')
      .field('imgFilter', 'constructor');
    expect(unknown.status).toBe(400);

    const traversal = await agent
      .post('/api/img-filter-add')
      .field('imgSrc', '../package.json')
      .field('imgFilter', 'invert');
    expect(traversal.status).toBe(400);
  });

  it('deletes only files inside uploads', async () => {
    const { agent } = await signUp(app);
    await writeFile(path.join(app.uploadsDir, 'user-del.png'), 'x');
    await agent.post('/api/new-post').field('imageSrc', 'user-del.png');
    const ok = await agent.delete('/api/delete-img').field('img', 'user-del.png');
    expect(ok.status).toBe(200);

    const traversal = await agent.delete('/api/delete-img').field('img', '../package.json');
    expect(traversal.status).toBe(404);
  });
});

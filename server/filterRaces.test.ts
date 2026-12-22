import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Jimp } from 'jimp';
import { describe, expect, it } from 'vitest';
import { withImageLock } from './lib/imageLock.ts';
import { WRITE_LIMITS } from './lib/writeLimits.ts';
import { setupTestApp, signUp, type Agent } from './test/setup.ts';

const app = setupTestApp();
// A new name for every test: the uploads folder, with its kept originals, is shared
let name = '';
let images = 0;
const file = () => path.join(app.uploadsDir, name);
const RED = 0xff0000ff;
const CYAN = 0x00ffffff;

/** A user whose post shows a red image, large enough for a filter to take a while. */
async function redImage(): Promise<{ agent: Agent; original: Buffer }> {
  name = `user-race-${images++}.png`;
  const original = await new Jimp({ width: 600, height: 600, color: RED }).getBuffer('image/png');
  await writeFile(file(), original);
  const { agent } = await signUp(app);
  await agent.post('/api/posts').send({ imageSrc: name });
  return { agent, original };
}

const invert = (agent: Agent) =>
  agent.post(`/api/uploads/${name}/filters`).send({ filter: 'invert' });
const color = async () => (await Jimp.read(file())).getPixelColor(300, 300);

describe('filters on the same image at the same time', () => {
  it('are all applied, one after another', async () => {
    const { agent } = await redImage();
    const answers = await Promise.all([invert(agent), invert(agent), invert(agent)]);
    expect(answers.map(res => res.status)).toEqual([204, 204, 204]);
    // Inverted an odd number of times
    expect(await color()).toBe(CYAN);
  });

  it('a restore during a filter brings the original back', async () => {
    const { agent, original } = await redImage();
    const filter = invert(agent).then(res => res.status);
    // The kept original appears right before the filter starts
    const kept = path.join(app.uploadsDir, '.originals', name);
    while (!existsSync(kept)) await new Promise(resolve => setTimeout(resolve, 2));

    const restored = await agent.delete(`/api/uploads/${name}/filters`);

    expect(await filter).toBe(204);
    expect(restored.status).toBe(204);
    expect((await readFile(file())).equals(original)).toBe(true);
  });

  it('a failed filter leaves the image alone and no temporary file behind', async () => {
    const { agent, original } = await redImage();
    // A valid header with broken pixel data: it passes the size check, decoding fails
    const broken = Buffer.concat([original.subarray(0, 60), Buffer.alloc(200, 1)]);
    await writeFile(file(), broken);

    expect((await invert(agent)).status).toBe(400);

    expect((await readFile(file())).equals(broken)).toBe(true);
    expect((await readdir(app.uploadsDir)).filter(entry => entry.startsWith('.filter-'))).toEqual(
      []
    );
  });
});

describe('filter limit', () => {
  it(`${WRITE_LIMITS.filters.limit} an hour per user`, async () => {
    const { agent } = await signUp(app);
    const unknown = () => agent.post('/api/uploads/user-x.png/filters').send({ filter: 'nope' });
    for (let i = 0; i < WRITE_LIMITS.filters.limit; i++) expect((await unknown()).status).toBe(400);
    expect((await unknown()).status).toBe(429);
  });
});

describe('withImageLock', () => {
  it('runs in order, treats names case-insensitively and survives failures', async () => {
    const log: string[] = [];
    const slow = withImageLock('/u/A.png', async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
      log.push('first');
      throw new Error('failed');
    });
    const next = withImageLock('/u/a.png', async () => log.push('second'));
    const other = withImageLock('/u/b.png', async () => log.push('other'));

    await expect(slow).rejects.toThrow('failed');
    await Promise.all([next, other]);
    expect(log).toEqual(['other', 'first', 'second']);
  });
});

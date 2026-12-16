import { existsSync } from 'node:fs';
import { utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ORPHAN_MAX_AGE_MS, removeOrphanUploads } from './lib/orphanUploads.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { registerUser, setupTestApp } from './test/setup.ts';

const app = setupTestApp();

/** Writes a file into uploads with the given age. */
async function upload(name: string, ageMs: number): Promise<string> {
  const file = path.join(app.uploadsDir, name);
  await writeFile(file, 'x');
  const time = new Date(Date.now() - ageMs);
  await utimes(file, time, time);
  return file;
}

describe('removeOrphanUploads', () => {
  const old = ORPHAN_MAX_AGE_MS + 60_000;

  it('removes only old files that nothing references', async () => {
    const user = await registerUser(app.request);
    await User.updateOne({ _id: user._id }, { foto: 'user-photo.png' });
    await Post.create({ user: user._id, imageSrc: 'uploads/user-legacy.png' });

    const orphan = await upload('user-orphan.png', old);
    const fresh = await upload('user-fresh.png', 1000);
    const photo = await upload('user-photo.png', old);
    // Referenced with the old "uploads/" prefix and different case
    const legacy = await upload('USER-LEGACY.png', old);
    const hidden = await upload('.gitkeep', old);

    const removed = await removeOrphanUploads(app.uploadsDir);

    expect(removed).toEqual(['user-orphan.png']);
    expect(existsSync(orphan)).toBe(false);
    for (const kept of [fresh, photo, legacy, hidden]) expect(existsSync(kept)).toBe(true);
  });

  it('keeps files younger than the age limit', async () => {
    expect(await removeOrphanUploads(app.uploadsDir, { now: 0 })).toEqual([]);
  });
});

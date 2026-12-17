import { describe, expect, it, vi } from 'vitest';
import { removeUnconfirmedAccounts, UNCONFIRMED_ACCOUNT_TTL_MS } from './lib/accounts.ts';
import { Post } from './models/Post.ts';
import { User } from './models/User.ts';
import { placeUpload, registerUser, setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();
const LATER = Date.now() + UNCONFIRMED_ACCOUNT_TTL_MS + 60_000;

describe('accounts nobody confirmed', () => {
  it('are removed after 7 days, with their likes, and their address is free again', async () => {
    const owner = await signUp(app, { login: 'owner@example.com', name: 'Owner' });
    const post = await owner.agent
      .post('/api/posts')
      .field('imageSrc', await placeUpload(app, 'p.png'));
    const squatter = await signUp(app, { login: 'victim@example.com' }, { confirmed: false });
    await squatter.agent.put(`/api/posts/${post.body._id}/likes`);
    const ended = vi.fn();

    expect(await removeUnconfirmedAccounts(app.uploadsDir, ended, LATER)).toBe(1);

    expect(await User.exists({ login: 'victim@example.com' })).toBeNull();
    expect((await Post.findById(post.body._id))?.likes).toEqual([]);
    expect(ended).toHaveBeenCalledWith({ userId: squatter.user._id });
    const again = await registerUser(app.request, { login: 'victim@example.com' });
    expect(again.login).toBe('victim@example.com');
  });

  it('keep confirmed accounts and unconfirmed ones younger than 7 days', async () => {
    await registerUser(app.request, { login: 'fresh@example.com' }, { confirmed: false });
    await registerUser(app.request, { login: 'old@example.com' });

    expect(await removeUnconfirmedAccounts(app.uploadsDir)).toBe(0);
    // Confirmed accounts stay however old they are
    expect(await removeUnconfirmedAccounts(app.uploadsDir, undefined, LATER)).toBe(1);
    expect(await User.exists({ login: 'old@example.com' })).not.toBeNull();
  });
});

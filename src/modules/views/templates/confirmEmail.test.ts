import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser } from '../../../types.ts';
import { ApiError, DataService } from '../../services/dataService.ts';
import { confirmBanner, confirmEmailPage } from './confirmEmail.ts';

const ann: CurrentUser = {
  _id: 'u1',
  login: 'ann@example.com',
  name: 'Ann',
  photo: '',
  emailVerified: false
};

beforeEach(() => {
  DataService.clearSession();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe('confirmation banner', () => {
  it('shows only for a signed-in user whose email is not confirmed', () => {
    expect(confirmBanner(null)).toEqual([]);
    expect(confirmBanner({ ...ann, emailVerified: true })).toEqual([]);
    // Users loaded from a server without the field are treated as confirmed
    expect(confirmBanner({ ...ann, emailVerified: undefined })).toEqual([]);

    const [banner] = confirmBanner(ann);
    expect(banner?.textContent).toContain('ann@example.com');
  });

  it('escapes the address', () => {
    const [banner] = confirmBanner({ ...ann, login: '<img src=x onerror=alert(1)>@x.y' });
    expect(banner?.querySelector('img')).toBeNull();
  });

  it('sends the link again and says so', async () => {
    const resend = vi.spyOn(DataService, 'resendConfirmation').mockResolvedValue({ status: 'ok' });
    const [banner] = confirmBanner(ann);
    banner?.querySelector('button')?.click();

    await vi.waitFor(() => expect(resend).toHaveBeenCalledOnce());
    await vi.waitFor(() =>
      expect(banner?.querySelector('[role=status]')?.textContent).toMatch(/Check your inbox/)
    );
  });

  it('goes away when the address was confirmed meanwhile', async () => {
    vi.spyOn(DataService, 'resendConfirmation').mockRejectedValue(new ApiError(409, 'done'));
    const [banner] = confirmBanner(ann);
    if (!banner) throw new Error('No banner');
    document.body.replaceChildren(banner);
    banner.querySelector('button')?.click();

    await vi.waitFor(() => expect(document.body.contains(banner)).toBe(false));
    expect(DataService.getCurrent()?.emailVerified).toBe(true);
  });
});

describe('confirmation page', () => {
  it('confirms and updates the signed-in user', async () => {
    DataService.installCurrentUser(ann);
    const confirm = vi.spyOn(DataService, 'confirmEmail').mockResolvedValue(null);

    const page = await confirmEmailPage('tok');

    expect(confirm).toHaveBeenCalledWith('tok');
    expect(page.textContent).toContain('Email confirmed');
    expect(page.querySelector('a')?.getAttribute('href')).toBe('#/');
    expect(DataService.getCurrent()?.emailVerified).toBe(true);
  });

  it('explains an expired link and sends a signed-out visitor to log in', async () => {
    vi.spyOn(DataService, 'confirmEmail').mockRejectedValue(new ApiError(400, 'expired'));
    const page = await confirmEmailPage('old');
    expect(page.textContent).toContain('Link expired');
    expect(page.querySelector('a')?.getAttribute('href')).toBe('#login');
  });
});

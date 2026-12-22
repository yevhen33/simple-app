import { afterEach, describe, expect, it, vi } from 'vitest';
import { ERRORSFORM } from '../../../helper/variables.ts';
import {
  forgotPasswordPage,
  resetPasswordPage
} from '../../../views/templates/passwordResetPages.ts';
import { ApiError, DataService } from '../../dataService.ts';
import { requestPasswordReset, resetPassword, resetTokenFromHash } from './passwordReset.ts';

function form(page: HTMLElement): HTMLFormElement {
  const element = page.querySelector('form');
  if (!element) throw new Error('No form');
  document.body.replaceChildren(page);
  return element;
}

function fill(element: HTMLFormElement, name: string, value: string): void {
  const input = element.querySelector<HTMLInputElement>(`[name=${name}]`);
  if (!input) throw new Error(`No ${name} field`);
  input.value = value;
}

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = '';
});

describe('password reset forms', () => {
  it('reads the token from a #reset link', () => {
    expect(resetTokenFromHash('#reset:abc_DEF-1')).toBe('abc_DEF-1');
    expect(resetTokenFromHash('#reset')).toBe('');
  });

  it('asks for a link and says the same whatever the answer', async () => {
    const request = vi
      .spyOn(DataService, 'requestPasswordReset')
      .mockResolvedValue({ status: 'ok' });
    const element = form(forgotPasswordPage());
    fill(element, 'login', 'ann@example.com');

    await requestPasswordReset(element);

    expect(request).toHaveBeenCalledWith('ann@example.com');
    const notice = element.querySelector('.form-error');
    expect(notice?.classList.contains('notice')).toBe(true);
    expect(notice?.textContent).toMatch(/Check your inbox/);
  });

  it('sends the token from the link with the new password', async () => {
    const reset = vi.spyOn(DataService, 'resetPassword').mockResolvedValue(null);
    window.location.hash = '#reset:tok123';
    const element = form(resetPasswordPage());
    fill(element, 'password', 'brand-new-pass');

    await resetPassword(element);

    expect(reset).toHaveBeenCalledWith('tok123', 'brand-new-pass');
    expect(element.querySelector('button.btn')).toBeNull();
    expect(element.querySelector('.form-error')?.textContent).toMatch(/password is changed/);
  });

  it('explains an expired link', async () => {
    vi.spyOn(DataService, 'resetPassword').mockRejectedValue(new ApiError(400, 'expired'));
    window.location.hash = '#reset:old';
    const element = form(resetPasswordPage());

    await resetPassword(element);

    expect(element.querySelector('.form-error')?.textContent).toBe(ERRORSFORM.resetLink);
    expect(element.querySelector('button.btn')).not.toBeNull();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logPage } from '../../views/templates/logPage.ts';
import { ERRORSFORM } from '../../helper/variables.ts';
import { ApiError, DataService } from '../dataService.ts';

function renderLogin() {
  const page = logPage();
  document.body.replaceChildren(page);
  const form = page.querySelector('form') as HTMLFormElement;
  const fill = (id: string, value: string) => {
    (form.querySelector(`#${id}`) as HTMLInputElement).value = value;
  };
  const submit = () => {
    form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    return vi.waitFor(() =>
      expect(form.querySelector<HTMLButtonElement>('button.btn')?.disabled).toBe(false)
    );
  };
  return { form, fill, submit };
}

beforeEach(() => {
  // The signed-in user lives in module memory, so clearing localStorage is not enough
  DataService.clearSession();
  localStorage.clear();
  window.location.hash = '';
});

describe('login form', () => {
  it('does not call the API when fields are invalid', async () => {
    const findUser = vi.spyOn(DataService, 'findUser');
    const { form, fill, submit } = renderLogin();
    fill('login', 'nope');
    await submit();

    expect(findUser).not.toHaveBeenCalled();
    expect(form.querySelector('.form-error')?.classList.contains('show')).toBe(true);
  });

  it('signs in and stores the user without a password', async () => {
    vi.spyOn(DataService, 'findUser').mockResolvedValue({
      _id: 'u1',
      login: 'ann@example.com',
      name: 'Ann',
      photo: '',
      gender: '',
      date: '',
      created: ''
    });
    const { fill, submit } = renderLogin();
    fill('login', 'ann@example.com');
    fill('password', 'secret123');
    await submit();

    expect(DataService.getCurrent()).toEqual({
      _id: 'u1',
      login: 'ann@example.com',
      name: 'Ann',
      photo: '',
      emailVerified: true,
      isModerator: false
    });
    expect(window.location.hash).toBe('#/');
  });

  it('shows an error for wrong credentials', async () => {
    vi.spyOn(DataService, 'findUser').mockResolvedValue(false);
    const { form, fill, submit } = renderLogin();
    fill('login', 'ann@example.com');
    fill('password', 'secret123');
    await submit();

    expect(form.querySelector('.form-error')?.textContent).toBe(
      'This user does not exist, check the data.'
    );
  });

  it('submits once per click even after the page was rendered several times', async () => {
    const findUser = vi.spyOn(DataService, 'findUser').mockResolvedValue(false);
    logPage();
    logPage();
    const { fill, submit } = renderLogin();
    fill('login', 'ann@example.com');
    fill('password', 'secret123');
    await submit();

    expect(findUser).toHaveBeenCalledTimes(1);
  });
});

describe('a form sent before the email is confirmed', () => {
  it('says to confirm the email instead of a generic error', async () => {
    vi.spyOn(DataService, 'findUser').mockRejectedValue(new ApiError(403, 'Email not confirmed'));
    const { form, fill, submit } = renderLogin();
    fill('login', 'ann@example.com');
    fill('password', 'secret123');
    await submit();

    expect(form.querySelector('.form-error')?.textContent).toBe(ERRORSFORM.emailNotConfirmed);
  });
});

describe('a form sent too often', () => {
  it('says to try again later', async () => {
    vi.spyOn(DataService, 'findUser').mockRejectedValue(new ApiError(429, 'Too many requests'));
    const { form, fill, submit } = renderLogin();
    fill('login', 'ann@example.com');
    fill('password', 'secret123');
    await submit();

    expect(form.querySelector('.form-error')?.textContent).toBe(ERRORSFORM.tooOften);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataService } from '../services/dataService.ts';
import { locationHandler } from './router.ts';
import { routes } from './routs.ts';

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '<meta name="description" content="">';
  document.body.innerHTML = '<header></header><main id="root"></main>';
});

async function go(hash: string) {
  window.location.hash = hash;
  await locationHandler();
}

describe('locationHandler', () => {
  it('sends signed-out visitors to the login page', async () => {
    await go('#feed');
    expect(window.location.hash).toBe('#login');
  });

  it('renders the page, its title and description', async () => {
    await go('#login');
    expect(document.querySelector('#root form#user-login')).not.toBeNull();
    expect(document.title).toBe('Log in | App');
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'Log in Page'
    );
  });

  it('shows 404 for unknown pages', async () => {
    await go('#does-not-exist');
    expect(document.querySelector('#root .err')).not.toBeNull();
  });

  it('lets the page clean up when leaving it', async () => {
    DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
    const page = routes.get('/');
    if (!page) throw new Error('missing route');
    const destroy = vi.fn();
    page.template.destroy = destroy;

    await go('#/');
    await go('#login');

    expect(destroy).toHaveBeenCalledTimes(1);
    delete page.template.destroy;
  });

  it('falls back to 404 if a page fails to render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
    vi.spyOn(DataService, 'getUsersList').mockRejectedValue(new Error('offline'));

    await go('#all');
    expect(document.querySelector('#root .err')).not.toBeNull();
  });
});

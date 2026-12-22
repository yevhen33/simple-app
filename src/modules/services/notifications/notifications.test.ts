import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppNotification } from '../../../types.ts';
import { notificationsPage } from '../../views/models/pages/notificationsView.ts';
import { DataService } from '../dataService.ts';

type Handler = (data: unknown) => void;
const fakeSocket = vi.hoisted(() => ({
  handlers: new Map<string, (data: unknown) => void>(),
  opened: 0,
  connect: vi.fn(),
  disconnect: vi.fn()
}));
vi.mock('socket.io-client', () => ({
  io: () => {
    fakeSocket.opened += 1;
    return {
      on: (event: string, handler: Handler) => fakeSocket.handlers.set(event, handler),
      connect: fakeSocket.connect,
      disconnect: fakeSocket.disconnect
    };
  }
}));

const { setUnread, startNotifications, stopNotifications } =
  await import('./notificationCenter.ts');

const item = (overrides: Partial<AppNotification> = {}): AppNotification => ({
  _id: 'n1',
  type: 'reply',
  actor: { _id: 'u2', name: '<i>Bob</i>', photo: '' },
  post: 'p1',
  comment: 'c1',
  read: false,
  created: new Date().toISOString(),
  ...overrides
});

const badge = () => document.querySelector<HTMLElement>('.bell-count');
const link = () => document.querySelector<HTMLElement>('#nav-notifications');

beforeEach(() => {
  document.body.innerHTML = `<header><a id="nav-notifications" hidden aria-label="Notifications">
    <span class="bell-count" hidden></span></a></header><main id="root"></main>`;
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
});
afterEach(() => {
  stopNotifications();
  fakeSocket.handlers.clear();
  fakeSocket.opened = 0;
  vi.restoreAllMocks();
  fakeSocket.connect.mockClear();
  fakeSocket.disconnect.mockClear();
});

describe('the bell', () => {
  it('shows the unread count once signed in and counts live notifications', async () => {
    vi.spyOn(DataService, 'countUnreadNotifications').mockResolvedValue(2);
    startNotifications();

    expect(link()?.hidden).toBe(false);
    await vi.waitFor(() => expect(badge()?.textContent).toBe('2'));
    expect(link()?.getAttribute('aria-label')).toBe('Notifications, 2 unread');

    fakeSocket.handlers.get('notification')?.(item());
    expect(badge()?.textContent).toBe('3');
  });

  it('keeps one connection per user and opens a new one for another user', async () => {
    let answerAnn: (count: number) => void = () => undefined;
    vi.spyOn(DataService, 'countUnreadNotifications')
      .mockReturnValueOnce(new Promise(resolve => (answerAnn = resolve)))
      .mockResolvedValueOnce(1);
    startNotifications();
    startNotifications();
    expect(fakeSocket.opened).toBe(1);

    DataService.installCurrentUser({ _id: 'u2', login: 'b@b.c', name: 'Bob', photo: '' });
    startNotifications();
    expect(fakeSocket.disconnect).toHaveBeenCalledOnce();
    expect(fakeSocket.opened).toBe(2);
    await vi.waitFor(() => expect(badge()?.textContent).toBe('1'));

    // Ann's late answer must not show up for Bob
    answerAnn(7);
    await Promise.resolve();
    expect(badge()?.textContent).toBe('1');
  });

  it('reconnects when the server closes the connection, and catches up on the count', async () => {
    const count = vi
      .spyOn(DataService, 'countUnreadNotifications')
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(4);
    startNotifications();
    fakeSocket.handlers.get('connect')?.(undefined);
    expect(count).toHaveBeenCalledOnce();

    fakeSocket.handlers.get('disconnect')?.('transport close');
    expect(fakeSocket.connect).not.toHaveBeenCalled();
    fakeSocket.handlers.get('disconnect')?.('io server disconnect');
    expect(fakeSocket.connect).toHaveBeenCalledOnce();

    fakeSocket.handlers.get('connect')?.(undefined);
    await vi.waitFor(() => expect(badge()?.textContent).toBe('4'));
  });

  it('hides the badge at zero, caps it at 99+, and hides the bell on sign-out', () => {
    vi.spyOn(DataService, 'countUnreadNotifications').mockResolvedValue(0);
    startNotifications();
    setUnread(0);
    expect(badge()?.hidden).toBe(true);
    setUnread(150);
    expect(badge()?.textContent).toBe('99+');

    stopNotifications();
    expect(link()?.hidden).toBe(true);
    expect(badge()?.hidden).toBe(true);
  });
});

describe('notifications page', () => {
  it('lists them, escaped and linked to the post, and marks them as read', async () => {
    vi.spyOn(DataService, 'getNotifications').mockResolvedValue([
      item(),
      item({ _id: 'n2', type: 'post-like', read: true })
    ]);
    const markRead = vi.spyOn(DataService, 'markNotificationsRead').mockResolvedValue(null);
    setUnread(2);

    const page = await notificationsPage.render();

    const entries = page.querySelectorAll<HTMLAnchorElement>('.notification');
    expect(entries).toHaveLength(2);
    expect(entries[0]?.textContent).toMatch(/<i>Bob<\/i>\s+replied to your comment/);
    expect(entries[0]?.getAttribute('href')).toBe('#comments:p1');
    expect(entries[0]?.classList.contains('unread')).toBe(true);
    expect(entries[1]?.classList.contains('unread')).toBe(false);
    expect(markRead).toHaveBeenCalledWith();
    await vi.waitFor(() => expect(badge()?.hidden).toBe(true));
  });

  it('shows new ones at the top while open, and stops after leaving', async () => {
    vi.spyOn(DataService, 'countUnreadNotifications').mockResolvedValue(0);
    vi.spyOn(DataService, 'getNotifications').mockResolvedValue([]);
    const markRead = vi.spyOn(DataService, 'markNotificationsRead').mockResolvedValue(null);
    startNotifications();
    const page = await notificationsPage.render();
    expect(page.textContent).toContain('Nothing yet.');

    fakeSocket.handlers.get('notification')?.(item({ _id: 'n9', type: 'comment' }));
    expect(page.querySelector('.notification')?.textContent).toContain('commented on your post');
    expect(page.textContent).not.toContain('Nothing yet.');
    expect(markRead).toHaveBeenLastCalledWith(['n9']);

    notificationsPage.destroy();
    fakeSocket.handlers.get('notification')?.(item({ _id: 'n10' }));
    expect(page.querySelectorAll('.notification')).toHaveLength(1);
  });

  it('left while loading, marks nothing as read and stops listening', async () => {
    vi.spyOn(DataService, 'countUnreadNotifications').mockResolvedValue(2);
    let answer: (list: AppNotification[]) => void = () => undefined;
    vi.spyOn(DataService, 'getNotifications').mockReturnValue(
      new Promise(resolve => (answer = resolve))
    );
    const markRead = vi.spyOn(DataService, 'markNotificationsRead').mockResolvedValue(null);
    startNotifications();

    const rendering = notificationsPage.render();
    notificationsPage.destroy();
    answer([item()]);
    await rendering;
    fakeSocket.handlers.get('notification')?.(item({ _id: 'n2' }));

    expect(markRead).not.toHaveBeenCalled();
  });
});

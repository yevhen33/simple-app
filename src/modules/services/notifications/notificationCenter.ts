import { io } from 'socket.io-client';
import type { AppNotification } from '../../../types.ts';
import { UNAUTHORIZED, type ChatSocket } from '../chat-service/chatSocket.ts';
import { DataService } from '../dataService.ts';

/** A socket kept open on every page while signed in; the server pushes notifications on it. */
let socket: ChatSocket | null = null;
let unread = 0;
const listeners = new Set<(notification: AppNotification) => void>();

function bell(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#nav-notifications');
}

/** Shows the unread count on the bell; zero hides the badge. */
export function setUnread(count: number): void {
  unread = Math.max(0, count);
  const link = bell();
  const badge = link?.querySelector<HTMLElement>('.bell-count');
  if (!link || !badge) return;
  badge.textContent = unread > 99 ? '99+' : String(unread);
  badge.hidden = unread === 0;
  link.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
}

/** Called for each notification that arrives while a page is open. */
export function onNotification(listener: (notification: AppNotification) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Connects once per sign-in and loads the unread count; later calls do nothing. */
export function startNotifications(): void {
  const link = bell();
  if (link) link.hidden = false;
  if (socket) return;

  socket = io();
  socket.on('notification', notification => {
    setUnread(unread + 1);
    for (const listener of listeners) listener(notification);
  });
  socket.on('connect_error', err => {
    // The session is gone; the next page load or sign-in starts over
    if (err.message === UNAUTHORIZED) stopNotifications();
  });
  DataService.countUnreadNotifications()
    .then(setUnread)
    .catch((err: unknown) => console.error('Loading the notification count failed', err));
}

export function stopNotifications(): void {
  socket?.disconnect();
  socket = null;
  setUnread(0);
  const link = bell();
  if (link) link.hidden = true;
}

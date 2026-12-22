import { io } from 'socket.io-client';
import type { AppNotification } from '../../../types.ts';
import { UNAUTHORIZED, type ChatSocket } from '../chat-service/chatSocket.ts';
import { DataService } from '../dataService.ts';

/** A socket kept open on every page while signed in; the server pushes notifications on it. */
let socket: ChatSocket | null = null;
/** Whose notifications the socket receives. */
let socketUserId: string | null = null;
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

function loadUnread(from: ChatSocket): void {
  DataService.countUnreadNotifications()
    .then(count => {
      // Another user may have signed in while the answer was on its way
      if (socket === from) setUnread(count);
    })
    .catch((err: unknown) => console.error('Loading the notification count failed', err));
}

/** Connects once per signed-in user and loads the unread count; repeated calls do nothing. */
export function startNotifications(): void {
  const userId = DataService.requireCurrent()._id;
  if (socket && socketUserId !== userId) stopNotifications();
  const link = bell();
  if (link) link.hidden = false;
  if (socket) return;

  const opened: ChatSocket = io();
  socket = opened;
  socketUserId = userId;
  opened.on('notification', notification => {
    setUnread(unread + 1);
    for (const listener of listeners) listener(notification);
  });
  opened.on('disconnect', reason => {
    // The session was replaced or ended. socket.io does not retry this by itself; a new
    // handshake uses the current session, or is refused when there is none
    if (reason === 'io server disconnect' && socket === opened) opened.connect();
  });
  let connectedBefore = false;
  opened.on('connect', () => {
    // Whatever arrived while the connection was down was not pushed
    if (connectedBefore) loadUnread(opened);
    connectedBefore = true;
  });
  opened.on('connect_error', err => {
    // The session is gone; the next page load or sign-in starts over
    if (err.message === UNAUTHORIZED && socket === opened) stopNotifications();
  });
  loadUnread(opened);
}

export function stopNotifications(): void {
  socket?.disconnect();
  socket = null;
  socketUserId = null;
  setUnread(0);
  const link = bell();
  if (link) link.hidden = true;
}

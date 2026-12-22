import type { AppNotification, NotificationType } from '../../../../types.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { getTimeDiff } from '../../../helper/utils/getTimeDiff.ts';
import { loadMore } from '../../../helper/utils/loadMore.ts';
import { NO_PHOTO } from '../../../helper/variables.ts';
import { DataService, LIST_PAGE_SIZE } from '../../../services/dataService.ts';
import { onNotification, setUnread } from '../../../services/notifications/notificationCenter.ts';
import type { View } from './baseView.ts';

const WHAT: Record<NotificationType, string> = {
  'post-like': 'liked your post',
  'comment-like': 'liked your comment',
  comment: 'commented on your post',
  reply: 'replied to your comment'
};

export function notificationItem(notification: AppNotification): HTMLElement {
  const { actor } = notification;
  return elementCreate({
    elem: 'a',
    class: notification.read ? 'notification' : 'notification, unread',
    attName: 'href',
    att: `#comments:${encodeURIComponent(notification.post)}`,
    content: `<img src="${escapeHtml(actor.photo || NO_PHOTO)}" alt="">
      <span class="notification-text"><strong>${escapeHtml(actor.name)}</strong>
        ${WHAT[notification.type]}</span>
      <span class="notification-time">${getTimeDiff(notification.created)}</span>`
  });
}

/** "#notifications": newest first; opening the page marks them all as read. */
class NotificationsView implements View {
  private unsubscribe: (() => void) | null = null;
  /** Changes whenever the page is opened or left. */
  private visit = 0;

  async render(): Promise<HTMLElement> {
    this.destroy();
    const visit = this.visit;
    setPageLayout({ main: true });
    DataService.requireCurrent();

    const wrapper = elementCreate({ elem: 'div', class: 'notifications' });
    const list = elementCreate({ elem: 'div', class: 'notifications-list' });
    const more = await loadMore(list, async page => {
      const notifications = await DataService.getNotifications(page);
      return {
        elements: notifications.map(notificationItem),
        hasMore: notifications.length === LIST_PAGE_SIZE
      };
    });
    if (list.childElementCount === 0) {
      list.append(elementCreate({ elem: 'p', class: 'notifications-empty', text: 'Nothing yet.' }));
    }
    wrapper.append(elementCreate({ elem: 'h1', text: 'Notifications' }), list, more);
    // Left while loading: nobody has seen these, so they stay unread
    if (visit !== this.visit) return wrapper;

    // Shown as unread this time, read from now on
    DataService.markNotificationsRead()
      .then(() => setUnread(0))
      .catch((err: unknown) => console.error('Marking notifications as read failed', err));

    // New ones show up at the top while the page is open, and count as seen
    this.unsubscribe = onNotification(notification => {
      list.querySelector('.notifications-empty')?.remove();
      list.prepend(notificationItem(notification));
      DataService.markNotificationsRead([notification._id])
        .then(() => setUnread(0))
        .catch((err: unknown) => console.error('Marking a notification as read failed', err));
    });
    return wrapper;
  }

  destroy(): void {
    this.visit += 1;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}

export const notificationsPage = new NotificationsView();

import { Notification, type NotificationType } from '../models/Notification.ts';
import { User } from '../models/User.ts';
import { isDuplicateKeyError } from './requests.ts';
import { logger } from './logger.ts';

/** A notification as the client gets it, from the list and from the live push. */
export interface NotificationPayload {
  _id: string;
  type: NotificationType;
  actor: { _id: string; name: string; photo: string };
  post: string;
  comment: string | null;
  read: boolean;
  created: string;
}

export type PushNotification = (recipient: string, notification: NotificationPayload) => void;

interface NotifyInput {
  recipient: string;
  actor: string;
  type: NotificationType;
  post: string;
  comment?: string;
}

/**
 * Records a notification and pushes it to the recipient's open tabs. Your own actions and
 * repeats (like, unlike, like again) notify nobody. Never throws: the action itself succeeded.
 */
export async function notify(
  push: PushNotification | undefined,
  input: NotifyInput
): Promise<void> {
  if (input.recipient === input.actor) return;
  try {
    const key = { ...input, comment: input.comment ?? null };
    if (await Notification.exists(key)) return;
    const saved = await Notification.create(key);
    const actor = await User.findById(input.actor, { name: 1, photo: 1 });
    if (!actor) return;
    push?.(input.recipient, {
      _id: saved._id.toString(),
      type: saved.type,
      actor: { _id: input.actor, name: actor.name, photo: actor.photo ?? '' },
      post: input.post,
      comment: input.comment ?? null,
      read: false,
      created: saved.created.toISOString()
    });
  } catch (err) {
    // Two identical requests at once: the unique index let only one through
    if (isDuplicateKeyError(err)) return;
    logger.error({ err, type: input.type }, 'Creating a notification failed');
  }
}

import { Router } from 'express';
import mongoose from 'mongoose';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { HttpError } from '../lib/httpError.ts';
import type { NotificationPayload } from '../lib/notifications.ts';
import { fields, paginate } from '../lib/requests.ts';
import { Notification } from '../models/Notification.ts';
import { remoteUser } from '../models/remoteUser.ts';
import type { RouteContext } from './context.ts';

/** The signed-in user's notifications. */
export function notificationRoutes(_context: RouteContext): Router {
  const router = Router();
  router.use('/notifications', requireAuth);

  // Newest first, a page at a time
  router.get('/notifications', async (req, res) => {
    const { skip, limit } = paginate(req.query);
    const notifications = await Notification.find({ recipient: currentUserId(req) })
      .sort({ created: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ actor: { _id: unknown; name: string; photo?: string } | null }>('actor', {
        name: 1,
        photo: 1
      });
    const payload: NotificationPayload[] = notifications.map(n => ({
      _id: n._id.toString(),
      type: n.type,
      actor: n.actor
        ? { _id: String(n.actor._id), name: n.actor.name, photo: n.actor.photo ?? '' }
        : { ...remoteUser },
      post: String(n.post),
      comment: n.comment ? String(n.comment) : null,
      read: n.read,
      created: n.created.toISOString()
    }));
    res.json(payload);
  });

  router.get('/notifications/unread-count', async (req, res) => {
    res.json(await Notification.countDocuments({ recipient: currentUserId(req), read: false }));
  });

  // { ids: [...] } marks those; no ids marks everything as read
  router.post('/notifications/read', async (req, res) => {
    const ids: unknown = fields(req).ids;
    const filter: Record<string, unknown> = { recipient: currentUserId(req), read: false };
    if (ids !== undefined) {
      if (!Array.isArray(ids) || !ids.every(id => mongoose.isObjectIdOrHexString(id))) {
        throw new HttpError(400, '"ids" must be a list of notification ids');
      }
      filter._id = { $in: ids };
    }
    await Notification.updateMany(filter, { read: true });
    res.status(204).end();
  });

  return router;
}

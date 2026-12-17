import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../lib/auth.ts';
import { HttpError } from '../lib/httpError.ts';
import { paginate, populateUser } from '../lib/requests.ts';
import { ChatMessage } from '../models/ChatMessage.ts';
import type { ChatMessagePayload } from '../socket.ts';
import type { RouteContext } from './context.ts';

/** Chat history: newest first, a page at a time, older than `?before=<message id>`. */
export function chatRoutes(_context: RouteContext): Router {
  const router = Router();

  router.get('/chat/messages', requireAuth, async (req, res) => {
    const { limit } = paginate(req.query);
    const before = req.query.before;
    const filter: Record<string, unknown> = {};
    if (before !== undefined) {
      if (typeof before !== 'string' || !mongoose.isObjectIdOrHexString(before)) {
        throw new HttpError(400, 'Invalid "before"');
      }
      filter._id = { $lt: before };
    }
    // Ids grow with time, so they order messages and serve as the cursor
    const messages = await ChatMessage.find(filter)
      .sort({ _id: -1 })
      .limit(limit)
      .populate<{ author: { _id: unknown; name: string } }>(populateUser('author', { name: 1 }));
    const payload: ChatMessagePayload[] = messages.map(message => ({
      _id: message._id.toString(),
      message: message.text,
      created: message.created.toISOString(),
      userId: String(message.author._id),
      name: message.author.name
    }));
    res.json(payload);
  });

  return router;
}

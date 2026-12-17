import { Router } from 'express';
import mongoose from 'mongoose';
import { createUserRateLimiter, currentUserId, requireAuth } from '../lib/auth.ts';
import { requireConfirmedEmail } from '../lib/emailConfirmation.ts';
import { HttpError } from '../lib/httpError.ts';
import { logger } from '../lib/logger.ts';
import { fields, idParam, isDuplicateKeyError, paginate, requireString } from '../lib/requests.ts';
import { Comment } from '../models/Comment.ts';
import { Post } from '../models/Post.ts';
import { REPORT_TARGETS, Report, type ReportTarget } from '../models/Report.ts';
import { User } from '../models/User.ts';
import type { RouteContext } from './context.ts';

const REPORT_LIMIT = { limit: 10, windowMs: 60 * 60 * 1000 };

/** What a moderator sees about the reported content. */
interface ReportedContent {
  text: string;
  author: { _id: string; name: string } | null;
  /** The page where the content is shown, as a client hash. */
  link: string;
}

function isReportTarget(value: unknown): value is ReportTarget {
  return typeof value === 'string' && (REPORT_TARGETS as readonly string[]).includes(value);
}

/** The reported post or comment, or null when it does not exist. */
async function findTarget(
  type: ReportTarget,
  id: string
): Promise<{ author: string; content: ReportedContent } | null> {
  if (type === 'post') {
    const post = await Post.findById(id, { title: 1, description: 1, user: 1 });
    if (!post) return null;
    return {
      author: String(post.user),
      content: {
        text: [post.title, post.description].filter(Boolean).join(': '),
        author: null,
        link: `#comments:${post._id.toString()}`
      }
    };
  }
  const comment = await Comment.findById(id, { content: 1, author: 1, post: 1 });
  if (!comment) return null;
  return {
    author: String(comment.author),
    content: { text: comment.content, author: null, link: `#comments:${String(comment.post)}` }
  };
}

/** Reporting posts and comments, and the moderators' queue of open reports. */
export function reportRoutes({ moderation }: RouteContext): Router {
  const router = Router();

  router.post(
    '/reports',
    requireAuth,
    requireConfirmedEmail,
    createUserRateLimiter(REPORT_LIMIT),
    async (req, res) => {
      const body = fields(req);
      const targetType = body.target;
      if (!isReportTarget(targetType)) throw new HttpError(400, '"target" must be post or comment');
      const id = requireString(body, 'id');
      const reason = requireString(body, 'reason').trim();
      const reporter = currentUserId(req);

      const target = mongoose.isObjectIdOrHexString(id) ? await findTarget(targetType, id) : null;
      if (!target)
        throw new HttpError(404, `${targetType === 'post' ? 'Post' : 'Comment'} not found`);
      if (target.author === reporter)
        throw new HttpError(400, 'You cannot report your own content');

      const duplicate = new HttpError(409, 'You have already reported this');
      if (await Report.exists({ reporter, targetType, target: id })) throw duplicate;
      try {
        // The unique index still catches two reports sent at the same moment
        const report = await Report.create({ reporter, targetType, target: id, reason });
        res.status(201).json({ _id: report._id.toString(), status: report.status });
      } catch (err) {
        if (isDuplicateKeyError(err)) throw duplicate;
        throw err;
      }
    }
  );

  // Moderators only from here on
  router.use('/reports', requireAuth, async (req, _res, next) => {
    await moderation.requireModerator(req);
    next();
  });

  // Open reports, newest first, with the content they are about
  router.get('/reports', async (req, res) => {
    const { skip, limit } = paginate(req.query);
    const reports = await Report.find({ status: 'open' })
      .sort({ created: -1 })
      .skip(skip)
      .limit(limit);

    const userIds = new Set<string>();
    const targets = await Promise.all(
      reports.map(async report => {
        const target = await findTarget(report.targetType, report.target.toString());
        userIds.add(String(report.reporter));
        if (target) userIds.add(target.author);
        return target;
      })
    );
    const users = await User.find({ _id: { $in: [...userIds] } }, { name: 1 });
    const names = new Map(users.map(user => [user._id.toString(), user.name]));
    const preview = (id: string) => ({ _id: id, name: names.get(id) ?? 'Remote User' });

    res.json(
      reports.map((report, i) => {
        const target = targets[i];
        return {
          _id: report._id.toString(),
          targetType: report.targetType,
          target: report.target.toString(),
          reason: report.reason,
          created: report.created.toISOString(),
          reporter: preview(String(report.reporter)),
          content: target ? { ...target.content, author: preview(target.author) } : null
        };
      })
    );
  });

  // Closes a report without touching the content; deleting the content drops its reports
  router.patch('/reports/:id', async (req, res) => {
    if (fields(req).status !== 'closed') throw new HttpError(400, '"status" must be closed');
    const report = await Report.findOneAndUpdate(
      { _id: idParam(req) },
      { status: 'closed', closedBy: currentUserId(req) },
      { returnDocument: 'after' }
    );
    if (!report) throw new HttpError(404, 'Report not found');
    logger.info(
      { reportId: report._id.toString(), moderator: currentUserId(req) },
      'Report closed'
    );
    res.json({ _id: report._id.toString(), status: report.status });
  });

  return router;
}

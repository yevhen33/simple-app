import { Schema, model, type InferSchemaType } from 'mongoose';

export const NOTIFICATION_TYPES = ['post-like', 'comment-like', 'comment', 'reply'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Old notifications are deleted by MongoDB itself. */
export const NOTIFICATION_DAYS = 90;

const notificationSchema = new Schema({
  recipient: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  actor: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  // Every notification is about a post (it is where the link goes) ...
  post: { ref: 'Post', type: Schema.Types.ObjectId, required: true },
  // ... and, except for post likes, about a comment: the liked one or the new one
  comment: { ref: 'Comment', type: Schema.Types.ObjectId, default: null },
  read: { type: Boolean, default: false },
  created: { type: Date, default: Date.now }
});

// Liking, unliking and liking again must not notify twice
notificationSchema.index(
  { recipient: 1, actor: 1, type: 1, post: 1, comment: 1 },
  { unique: true }
);
notificationSchema.index({ recipient: 1, created: -1 });
notificationSchema.index({ created: 1 }, { expireAfterSeconds: NOTIFICATION_DAYS * 24 * 60 * 60 });
// Removing notifications along with their post, comment or people
notificationSchema.index({ post: 1 });
notificationSchema.index({ comment: 1 });
notificationSchema.index({ actor: 1 });

export type NotificationData = InferSchemaType<typeof notificationSchema>;

export const Notification = model('Notification', notificationSchema);

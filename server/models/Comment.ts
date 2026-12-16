import { Schema, model, type InferSchemaType } from 'mongoose';
import { LIMITS } from '../lib/limits.ts';

const commentSchema = new Schema({
  content: {
    type: String,
    default: 'comment',
    maxlength: [LIMITS.comment, `Comment must be at most ${LIMITS.comment} characters`]
  },
  author: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  post: { ref: 'Post', type: Schema.Types.ObjectId, required: true },
  created: { type: Date, default: Date.now },
  likes: [{ ref: 'User', type: Schema.Types.ObjectId }],
  // Set only on replies: the id of the top-level comment being answered
  commentID: { type: String }
});

export type CommentData = InferSchemaType<typeof commentSchema>;

export const Comment = model('Comment', commentSchema);

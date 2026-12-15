import { Schema, model, type InferSchemaType } from 'mongoose';

const commentSchema = new Schema({
  content: { type: String, default: 'comment' },
  author: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  post: { ref: 'Post', type: Schema.Types.ObjectId, required: true },
  created: { type: Date, default: Date.now },
  likes: [{ ref: 'User', type: Schema.Types.ObjectId }],
  // Set only on replies: the id of the top-level comment being answered
  commentID: { type: String }
});

export type CommentData = InferSchemaType<typeof commentSchema>;

export const Comment = model('Comment', commentSchema);

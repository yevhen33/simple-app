import { Schema, model, type InferSchemaType } from 'mongoose';
import { LIMITS } from '../lib/limits.ts';

const postSchema = new Schema({
  title: {
    type: String,
    default: 'Post title',
    maxlength: [LIMITS.title, `Title must be at most ${LIMITS.title} characters`]
  },
  description: {
    type: String,
    default: 'Description post',
    maxlength: [LIMITS.description, `Description must be at most ${LIMITS.description} characters`]
  },
  imageSrc: { type: String, required: true },
  created: { type: Date, default: Date.now },
  user: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  likes: [{ ref: 'User', type: Schema.Types.ObjectId }]
});

// Feeds sort by date; "my posts" and account deletion look posts up by author
postSchema.index({ created: -1 });
postSchema.index({ user: 1, created: -1 });

export type PostData = InferSchemaType<typeof postSchema>;

export const Post = model('Post', postSchema);

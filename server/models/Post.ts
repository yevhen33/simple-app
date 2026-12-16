import { Schema, model, type InferSchemaType } from 'mongoose';
import { LIMITS } from '../lib/limits.ts';

const postSchema = new Schema({
  titlePost: {
    type: String,
    default: 'Post title',
    maxlength: [LIMITS.titlePost, `Title must be at most ${LIMITS.titlePost} characters`]
  },
  descriptionPost: {
    type: String,
    default: 'Description post',
    maxlength: [
      LIMITS.descriptionPost,
      `Description must be at most ${LIMITS.descriptionPost} characters`
    ]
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

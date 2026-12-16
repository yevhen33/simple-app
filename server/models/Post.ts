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

export type PostData = InferSchemaType<typeof postSchema>;

export const Post = model('Post', postSchema);

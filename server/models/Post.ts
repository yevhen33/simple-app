import { Schema, model, type InferSchemaType } from 'mongoose';

const postSchema = new Schema({
  titlePost: { type: String, default: 'Post title' },
  descriptionPost: { type: String, default: 'Description post' },
  imageSrc: { type: String, required: true },
  created: { type: Date, default: Date.now },
  user: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  likes: [{ ref: 'User', type: Schema.Types.ObjectId }]
});

export type PostData = InferSchemaType<typeof postSchema>;

export const Post = model('Post', postSchema);

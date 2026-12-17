import { Schema, model, type InferSchemaType } from 'mongoose';

/** How long chat history is kept; MongoDB deletes older messages by itself. */
export const CHAT_HISTORY_DAYS = 30;

const chatMessageSchema = new Schema({
  author: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  // The length limit lives in the socket handler, which trims and checks it first
  text: { type: String, required: true },
  created: { type: Date, default: Date.now }
});

chatMessageSchema.index({ created: 1 }, { expireAfterSeconds: CHAT_HISTORY_DAYS * 24 * 60 * 60 });
// Removing someone's messages along with their account
chatMessageSchema.index({ author: 1 });

export type ChatMessageData = InferSchemaType<typeof chatMessageSchema>;

export const ChatMessage = model('ChatMessage', chatMessageSchema);

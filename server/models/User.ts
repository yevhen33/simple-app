import { Schema, model, type InferSchemaType } from 'mongoose';

const userSchema = new Schema({
  name: { type: String, required: true, maxlength: 100, trim: true },
  login: { type: String, required: true, unique: true, trim: true, lowercase: true },
  foto: { type: String, default: '' },
  gender: { type: String, default: '' },
  date: { type: String, default: '' },
  // Hashed with bcrypt; never returned unless explicitly selected
  password: { type: String, required: true, select: false },
  // Bumped on a password change; sessions signed in under an older value are refused
  sessionVersion: { type: Number, default: 0, select: false },
  created: { type: Date, default: Date.now }
});

export type UserData = InferSchemaType<typeof userSchema>;

export const User = model('User', userSchema);

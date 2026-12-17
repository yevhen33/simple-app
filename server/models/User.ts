import { Schema, model, type InferSchemaType } from 'mongoose';
import { EMAIL, GENDERS, LIMITS, isValidBirthDate } from '../lib/limits.ts';

const userSchema = new Schema({
  name: {
    type: String,
    required: true,
    maxlength: [LIMITS.name, `Name must be at most ${LIMITS.name} characters`],
    trim: true
  },
  login: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    match: [EMAIL, 'Login must be an email address']
  },
  photo: { type: String, default: '' },
  gender: {
    type: String,
    default: '',
    // Widened to string[] so the inferred type stays string; mongoose still checks the values
    enum: { values: [...GENDERS] as string[], message: 'Gender must be male, female or empty' }
  },
  date: {
    type: String,
    default: '',
    validate: { validator: isValidBirthDate, message: 'Date must be a past day as YYYY-MM-DD' }
  },
  // Hashed with bcrypt; never returned unless explicitly selected
  password: { type: String, required: true, select: false },
  // Bumped on a password change; sessions signed in under an older value are refused
  sessionVersion: { type: Number, default: 0, select: false },
  // Accounts from before confirmation existed are marked confirmed by a start-up migration
  emailVerified: { type: Boolean, default: false },
  // A pending email confirmation: SHA-256 of the emailed token
  emailTokenHash: { type: String, select: false },
  emailTokenExpires: { type: Date, select: false },
  // A pending password reset: SHA-256 of the emailed token (never the token itself)
  resetTokenHash: { type: String, select: false },
  resetTokenExpires: { type: Date, select: false },
  // When the last few emails went to this address; see lib/emailBudget.ts
  confirmEmailLog: { type: [Date], select: false, default: undefined },
  resetEmailLog: { type: [Date], select: false, default: undefined },
  created: { type: Date, default: Date.now }
});

export type UserData = InferSchemaType<typeof userSchema>;

export const User = model('User', userSchema);

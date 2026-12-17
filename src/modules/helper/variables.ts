export const MAX_IMAGE_BYTES = 1024 * 1024;

export type FieldValue = string | File | undefined;

/** Mirrors server/lib/limits.ts: the server refuses anything beyond these. */
export const LIMITS = {
  name: 100,
  title: 100,
  description: 2000,
  comment: 1000,
  chatMessage: 1000,
  passwordMinChars: 8,
  passwordMaxBytes: 72
} as const;

const isNewPassword = (text: string): boolean =>
  [...text].length >= LIMITS.passwordMinChars &&
  new TextEncoder().encode(text).length <= LIMITS.passwordMaxBytes;
type Validator = (value: FieldValue, form: HTMLFormElement) => boolean;

const asText = (value: FieldValue): string => (typeof value === 'string' ? value : '');

export const VALIDATOR = {
  required: value => asText(value).length !== 0,
  min: value => asText(value).length > 1,
  email: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(asText(value)),
  password: value => isNewPassword(asText(value)),
  optionalPassword: value => asText(value).length === 0 || isNewPassword(asText(value)),
  // Needed only to set a new password
  currentPassword: (value, form) =>
    asText(value).length !== 0 ||
    (form.querySelector<HTMLInputElement>('#password')?.value ?? '') === '',
  confirm: (value, form) =>
    asText(value) === (form.querySelector<HTMLInputElement>('#password')?.value ?? ''),
  maxSize: value => value instanceof File && value.size < MAX_IMAGE_BYTES,
  maxSizeNotSure: value => !(value instanceof File) || value.size <= MAX_IMAGE_BYTES,
  comment: value => asText(value).length > 3
} satisfies Record<string, Validator>;

export type ValidatorName = keyof typeof VALIDATOR;

export function isValidatorName(name: string): name is ValidatorName {
  return Object.hasOwn(VALIDATOR, name);
}

export const FORMS = {
  login: 'user-login',
  register: 'user-register',
  change: 'user-change',
  post: 'new-post',
  editPost: 'post-edit',
  comment: 'comment',
  editComment: 'comment-edit',
  reply: 'reply',
  chat: 'chat',
  forgotPassword: 'password-forgot',
  resetPassword: 'password-reset'
} as const;

export const ERRORSFORM = {
  notUser: 'This user does not exist, check the data.',
  fildError: 'One of the fields contains an error, check the data and try again.',
  existUser: 'A user with the same name already exists.',
  wrongPassword: 'The current password is wrong.',
  resetLink: 'This link is invalid or has expired. Ask for a new one.',
  emailNotConfirmed: 'Confirm your email first: open the link we sent you.',
  tooOften: "You're doing that too often. Please try again later.",
  something: 'Something went wrong. Check the data and try again!'
} as const;

export const ERRORINPUT: Record<ValidatorName, string> = {
  required: 'This field is required',
  min: 'Minimum number of characters 2',
  email: 'Email is not true',
  password: 'From 8 characters up to 72 bytes',
  optionalPassword: 'From 8 characters up to 72 bytes',
  currentPassword: 'Enter your current password to set a new one',
  confirm: 'Not identical to password',
  maxSize: 'Add an image less than 1Mb',
  maxSizeNotSure: 'Add an image less than 1Mb',
  comment: 'Comment must be filled in and contain more than three characters'
};

export const imageFilters = [
  'blur',
  'grayscale',
  'invert',
  'contrast',
  'sepia',
  'brightness',
  'turn'
] as const;

export type ImageFilterName = (typeof imageFilters)[number];

export const NO_PHOTO = './img/not-foto.png';

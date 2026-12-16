/** Input limits shared by the schemas and the request handlers; the client mirrors them. */
export const LIMITS = {
  name: 100,
  titlePost: 100,
  descriptionPost: 2000,
  comment: 1000,
  passwordMinChars: 8,
  // bcrypt ignores everything after 72 bytes, so longer passwords would be silently cut
  passwordMaxBytes: 72
} as const;

export const GENDERS = ['', 'male', 'female'] as const;

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Empty, or a real calendar day (YYYY-MM-DD) between 1900 and today. */
export function isValidBirthDate(value: string): boolean {
  if (value === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Rejects days that roll over, like 2023-02-30
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  return date.getUTCFullYear() >= 1900 && date.getTime() <= Date.now();
}

import { escapeHtml } from './escapeHtml.ts';

/** Placeholder id the server gives users that no longer exist. */
const REMOVED_USER_ID = 'remote';

/** A user's name as a link to their profile; a removed user's name stays plain text. */
export function profileLink(
  user: { _id: string; name: string },
  className = 'profile-link'
): string {
  const name = escapeHtml(user.name);
  if (user._id === REMOVED_USER_ID) return name;
  return `<a class="${className}" href="#user:${encodeURIComponent(user._id)}">${name}</a>`;
}

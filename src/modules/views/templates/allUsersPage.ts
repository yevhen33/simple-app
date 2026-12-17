import type { UserPreview } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { NO_PHOTO } from '../../helper/variables.ts';

/** Read-only: people can change or delete only their own profile, from their own page. */
export function allUsersPage(user: UserPreview): HTMLElement {
  return elementCreate({
    elem: 'div',
    class: 'user',
    content: `
      <a class="user-link" href="#user:${encodeURIComponent(user._id)}">
        <div class="user-img"><img src="${escapeHtml(user.photo || NO_PHOTO)}" alt=""></div>
        ${escapeHtml(user.name)}
      </a>`
  });
}

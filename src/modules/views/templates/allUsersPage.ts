import type { User } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { NO_PHOTO } from '../../helper/variables.ts';

/** Read-only: people can change or delete only their own profile, from their own page. */
export function allUsersPage(user: User): HTMLElement {
  const id = escapeHtml(user._id);
  return elementCreate({
    elem: 'div',
    class: 'user',
    content: `
      <div class="user-img"><img src="${escapeHtml(user.foto || NO_PHOTO)}" alt=""></div>
      Name user - ${escapeHtml(user.name)},
      login user - ${escapeHtml(user.login)},
      id - ${id}`
  });
}

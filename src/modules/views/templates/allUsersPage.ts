import type { User } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { NO_PHOTO } from '../../helper/variables.ts';

export function allUsersPage(user: User): HTMLElement {
  const id = escapeHtml(user._id);
  return elementCreate({
    elem: 'div',
    class: 'user',
    content: `
      <div class="user-img"><img src="${escapeHtml(user.foto || NO_PHOTO)}" alt=""></div>
      Name user - ${escapeHtml(user.name)},
      login user - ${escapeHtml(user.login)},
      id - ${id}
      <button class="btn btn-small" data-event="change" data-user="${id}">Change</button>
      <button class="btn btn-small" data-event="delete" data-user="${id}">Delete</button>`
  });
}

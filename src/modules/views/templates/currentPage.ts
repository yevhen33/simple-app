import type { CurrentUser } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { NO_PHOTO } from '../../helper/variables.ts';

export function currentUserView(user: CurrentUser): HTMLElement {
  const id = escapeHtml(user._id);
  return elementCreate({
    elem: 'div',
    class: 'us',
    content: `
      <h1>Current User Data</h1> <br><br><br>
      <div class="user">
        <div class="user-img"><img src="${escapeHtml(user.photo || NO_PHOTO)}" alt="photo user"></div> <br><br>
        Hello, dear friend<strong> ${escapeHtml(user.name)}</strong>!<br>
        Your login - ${escapeHtml(user.login)}, <br> id - ${id}.<br>
        <button class="btn btn-small" data-event="change" data-user="${id}">Change</button>
        <button class="btn btn-small" data-event="delete" data-user="${id}">Delete</button>
      </div>`
  });
}

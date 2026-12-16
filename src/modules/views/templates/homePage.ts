import type { CurrentUser } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { NO_PHOTO } from '../../helper/variables.ts';

export function homePage(user: CurrentUser): HTMLElement {
  return elementCreate({
    elem: 'div',
    class: 'us',
    content: `
      <h1>Hi ${escapeHtml(user.name)}!</h1> <br>
      <div class="user-img"><img src="${escapeHtml(user.photo || NO_PHOTO)}" alt="photo user"></div> <br><br>
      <h3>You got to your page in the app.</h3>`
  });
}

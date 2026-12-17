import type { DataServiceType } from '../../../services/dataService.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { profileLink } from '../../../helper/utils/profileLink.ts';
import { getTimeDiff } from '../../../helper/utils/getTimeDiff.ts';
import { NO_PHOTO } from '../../../helper/variables.ts';

export async function commentTitleView(
  postId: string,
  Data: DataServiceType
): Promise<HTMLElement> {
  const wrapper = elementCreate({ elem: 'div', class: 'comment-info' });
  wrapper.append(elementCreate({ elem: 'h1', class: 'comment-title', text: 'Comments' }));

  const info = await Data.getCommentTitle(postId);
  const name = escapeHtml(info.user.name);
  const content = elementCreate({ elem: 'div', class: 'comment-cont' });
  content.append(
    elementCreate({
      elem: 'div',
      class: 'comment-cont_user',
      content: `<div class="comment-cont_user_img"><img src="${escapeHtml(info.user.photo || NO_PHOTO)}" alt="${name}"></div>
        <div class="comment-cont_user_name">${profileLink(info.user)}</div>`
    }),
    elementCreate({
      elem: 'div',
      class: 'comment-cont_post',
      content: `<div class="comment-cont_post_title">${escapeHtml(info.title)}</div>
        <div class="comment-cont_post_descr">${escapeHtml(info.description)}</div>
        <div class="comment-cont_post_date">${getTimeDiff(info.created)}</div>`
    })
  );
  wrapper.append(content);
  return wrapper;
}

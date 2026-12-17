import type { FeedPost } from '../../../types.ts';
import type { DataServiceType } from '../../services/dataService.ts';
import type { PostService } from '../../services/post-service/postService.ts';
import { qs } from '../../helper/utils/dom.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { profileLink } from '../../helper/utils/profileLink.ts';
import { reportActionError } from '../../helper/utils/toast.ts';
import { canRemove, reportButton } from '../../services/moderation/reportButton.ts';

export async function feedPosts(
  post: FeedPost,
  Data: DataServiceType,
  Services: typeof PostService
): Promise<HTMLElement> {
  const currentId = Data.requireCurrent()._id;
  const isOwner = currentId === post.user._id;
  const id = escapeHtml(post._id);
  const liked = post.likes.includes(currentId);

  const editAction = isOwner
    ? `<div class="feed-post_edit">
         <img src="./img/edit.svg" alt="edit post" data-event="post-edit" data-post="${id}">
       </div>`
    : '';
  // Moderators can remove anyone's post, but only the author edits it
  const deleteAction = canRemove(post.user._id)
    ? `<div class="feed-post_delete">
         <img src="./img/delete.svg" alt="delete post" data-event="post-delete" data-post="${id}">
       </div>`
    : '';
  const ownerActions = editAction + deleteAction;

  const commentCount = await Data.countCommentsPost(post._id);
  const commentCounter = commentCount > 0 ? `Comments: ${commentCount}` : '';

  const wrapper = elementCreate({
    elem: 'div',
    class: 'feed-post',
    content: `
      <div class="feed-img ${isOwner ? 'filterImg' : ''}">
        <div class="feed-img_filter">Add filter on photo</div>
        <img src="${escapeHtml(post.imageSrc)}" alt="post">
      </div>
      <div class="feed-post_info">
        <h3 class="feed-post_name">${profileLink(post.user)}</h3>
        <div class="feed-post_event">${ownerActions}</div>
      </div>
      <div class="feed-post_action">
        <div class="feed-post_like${liked ? ' like' : ''}" data-event="post-like" data-post="${id}"></div>
        <div class="feed-post_comment" data-post="${id}"></div>
      </div>
      <div class="feed-post_counter">Like: <span class="likes-counter">${post.likes.length}</span><div>${commentCounter}</div></div>
      <h2 class="feed-post_title">${escapeHtml(post.title)}</h2>
      <p class="feed-post_descr">${escapeHtml(post.description)}</p>
      <div class="feed-post_date">${new Date(post.created).toUTCString()}</div>`
  });

  if (!isOwner) qs(wrapper, '.feed-post_event').append(reportButton('post', post._id));

  const like = qs(wrapper, '.feed-post_like');
  const counter = qs(wrapper, '.likes-counter');

  like.addEventListener('click', () => {
    Services.postLike(like, counter).catch((err: unknown) => reportActionError('Like', err));
  });
  counter.addEventListener('click', async () => {
    const postLikes = await Data.likesPostID(post._id);
    Services.showLikes(counter, '.feed-post', postLikes.likes, 'Users like post');
  });
  qs(wrapper, '.feed-post_comment').addEventListener('click', () => {
    window.location.hash = `#comments:${post._id}`;
  });
  qs(wrapper, '.feed-img_filter').addEventListener('click', () => {
    window.location.hash = `#photofilter:${post._id}`;
  });

  return wrapper;
}

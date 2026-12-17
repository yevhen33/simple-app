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
    ? `<a class="feed-post_edit" href="#editpost:${id}" aria-label="Edit post">
         <img src="./img/edit.svg" alt="">
       </a>`
    : '';
  // Moderators can remove anyone's post, but only the author edits it
  const deleteAction = canRemove(post.user._id)
    ? `<button type="button" class="feed-post_delete" data-event="post-delete" data-post="${id}" aria-label="Delete post">
         <img src="./img/delete.svg" alt="">
       </button>`
    : '';
  const ownerActions = editAction + deleteAction;

  const commentCount = await Data.countCommentsPost(post._id);
  const commentCounter = commentCount > 0 ? `Comments: ${commentCount}` : '';

  const wrapper = elementCreate({
    elem: 'div',
    class: 'feed-post',
    content: `
      <div class="feed-img ${isOwner ? 'filterImg' : ''}">
        ${isOwner ? `<a class="feed-img_filter" href="#photofilter:${id}">Add filter on photo</a>` : ''}
        <img src="${escapeHtml(post.imageSrc)}" alt="post">
      </div>
      <div class="feed-post_info">
        <h3 class="feed-post_name">${profileLink(post.user)}</h3>
        <div class="feed-post_event">${ownerActions}</div>
      </div>
      <div class="feed-post_action">
        <button type="button" class="feed-post_like${liked ? ' like' : ''}" data-event="post-like" data-post="${id}" aria-label="Like" aria-pressed="${liked}"></button>
        <a class="feed-post_comment" href="#comments:${id}" aria-label="Comments"></a>
      </div>
      <div class="feed-post_counter">
        <button type="button" class="feed-post_likes" aria-haspopup="dialog"${post.likes.length ? '' : ' disabled'}>Like: <span class="likes-counter">${post.likes.length}</span></button>
        <div>${commentCounter}</div>
      </div>
      <h2 class="feed-post_title">${escapeHtml(post.title)}</h2>
      <p class="feed-post_descr">${escapeHtml(post.description)}</p>
      <div class="feed-post_date">${new Date(post.created).toUTCString()}</div>`
  });

  if (!isOwner) qs(wrapper, '.feed-post_event').append(reportButton('post', post._id));

  const like = qs(wrapper, '.feed-post_like');
  const counter = qs(wrapper, '.likes-counter');
  const showLikes = qs<HTMLButtonElement>(wrapper, '.feed-post_likes');

  like.addEventListener('click', () => {
    Services.postLike(like, counter)
      .catch((err: unknown) => reportActionError('Like', err))
      // Nobody to list until someone likes the post
      .finally(() => {
        showLikes.disabled = counter.textContent === '0';
      });
  });
  showLikes.addEventListener('click', () => {
    Data.likesPostID(post._id)
      .then(postLikes =>
        Services.showLikes(showLikes, '.feed-post', postLikes.likes, 'Users like post')
      )
      .catch((err: unknown) => reportActionError('Loading likes', err));
  });

  return wrapper;
}

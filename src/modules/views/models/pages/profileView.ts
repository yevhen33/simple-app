import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { loadMore } from '../../../helper/utils/loadMore.ts';
import { renderAll } from '../../../helper/utils/renderAll.ts';
import { NO_PHOTO } from '../../../helper/variables.ts';
import { DataService, LIST_PAGE_SIZE } from '../../../services/dataService.ts';
import { bindPostEvents } from '../../../services/post-service/postEvents.ts';
import { PostService } from '../../../services/post-service/postService.ts';
import { errorPage } from '../../templates/errorPage.ts';
import { feedPosts } from '../../templates/feedPostsPage.ts';
import type { View } from './baseView.ts';

/** "#user:<id>": someone's public profile (name and photo) and their posts, newest first. */
class ProfileView implements View {
  async render(userId: string): Promise<HTMLElement> {
    setPageLayout({ main: true, header: true });
    const user = userId ? await DataService.findUserID(userId) : null;
    if (!user) return errorPage();

    const header = elementCreate({
      elem: 'div',
      class: 'profile',
      content: `
        <div class="user-img"><img src="${escapeHtml(user.photo || NO_PHOTO)}" alt=""></div>
        <h1 class="profile-name">${escapeHtml(user.name)}</h1>`
    });

    const posts = elementCreate({ elem: 'div', class: 'feed-content' });
    const count = await DataService.countMyPosts(user._id);
    const title = elementCreate({
      elem: 'h2',
      class: 'profile-posts',
      text: count === 0 ? 'No posts yet' : `Posts: ${count}`
    });
    const more = await loadMore(posts, async page => {
      const list = await DataService.filterPostsId(user._id, page, LIST_PAGE_SIZE);
      const elements = await renderAll(list, post => feedPosts(post, DataService, PostService));
      return { elements, hasMore: list.length === LIST_PAGE_SIZE };
    });
    // Your own profile shows your posts with their edit and delete buttons
    bindPostEvents(posts);

    const wrapper = elementCreate({ elem: 'div', class: 'profile-page' });
    wrapper.append(header, title, posts, more);
    return wrapper;
  }
}

export const profilePage = new ProfileView();

import type { PostFilter } from '../../../../types.ts';
import { DataService } from '../../../services/dataService.ts';
import { FiltersPost } from '../../../services/post-service/filterPosts.ts';
import { PostService } from '../../../services/post-service/postService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { renderAll } from '../../../helper/utils/renderAll.ts';
import { feedPosts } from '../../templates/feedPostsPage.ts';
import { paginationView } from '../../templates/paginationView.ts';
import type { View } from './baseView.ts';

const LIMITS = [1, 3, 5] as const;
const MAX_PAGE_BUTTONS = 5;

const FILTER_BUTTONS: { text: string; title: string; filter: PostFilter }[] = [
  { text: 'New Top', title: 'New posts above', filter: 'newPosts' },
  { text: 'Old Top', title: 'Feed all posts', filter: 'oldPosts' },
  { text: 'My Posts', title: 'Only my posts', filter: 'myPosts' }
];

class FeedView implements View {
  private paginationLimit: number = DataService.getPaginationLimit() ?? 1;

  private bindPostEvents(root: HTMLElement): void {
    root.addEventListener('click', e => {
      if (!(e.target instanceof HTMLElement)) return;
      const { event, post } = e.target.dataset;
      if (!post) return;

      if (event === 'post-edit') {
        window.location.hash = `#editpost:${post}`;
      } else if (event === 'post-delete') {
        const card = e.target.closest('.feed-post');
        PostService.postDelete(post)
          .then(() => card?.remove())
          .catch((err: unknown) => console.error('Deleting the post failed', err));
      }
    });
  }

  private async pagination(postsWrapper: HTMLElement, paginationBlock: HTMLElement): Promise<void> {
    const currentPage = DataService.getCurrentPagePosts() ?? 1;
    DataService.installCurrentPagePosts(currentPage);
    const filter = DataService.getFilterPosts() ?? 'newPosts';
    DataService.installFilterPosts(filter);

    const [total, posts] = await Promise.all([
      FiltersPost.counterPosts(filter),
      FiltersPost.filterData(filter, currentPage, this.paginationLimit)
    ]);
    const cards = await renderAll(posts, post => feedPosts(post, DataService, PostService));
    postsWrapper.replaceChildren(...cards);
    this.paginationList(paginationBlock, total, postsWrapper);
  }

  private paginationList(parent: HTMLElement, total: number, postsWrapper: HTMLElement): void {
    parent.replaceChildren();
    if (total <= this.paginationLimit) return;

    const pagesCount = Math.ceil(total / this.paginationLimit);
    const wrapper = paginationView(DataService, pagesCount, MAX_PAGE_BUTTONS);
    // paginationView stores the chosen page on click; re-render after it did
    wrapper.addEventListener('click', e => {
      if (e.target instanceof HTMLElement && e.target.matches('.pagination-item.btn')) {
        this.refresh(postsWrapper, parent);
      }
    });
    parent.append(wrapper);
  }

  private refresh(postsWrapper: HTMLElement, paginationBlock: HTMLElement): void {
    this.pagination(postsWrapper, paginationBlock).catch((err: unknown) =>
      console.error('Loading posts failed', err)
    );
  }

  private limitButtons(
    parent: HTMLElement,
    postsWrapper: HTMLElement,
    paginationBlock: HTMLElement
  ): void {
    parent.replaceChildren(
      ...LIMITS.map(limit => {
        const button = elementCreate({
          elem: 'div',
          class: limit === this.paginationLimit ? 'btn, btn-limit, active' : 'btn, btn-limit',
          text: limit
        });
        button.addEventListener('click', () => {
          this.paginationLimit = limit;
          DataService.installPaginationLimit(limit);
          DataService.resetCurrentPagePosts();
          this.limitButtons(parent, postsWrapper, paginationBlock);
          this.refresh(postsWrapper, paginationBlock);
        });
        return button;
      })
    );
  }

  render(): HTMLElement {
    setPageLayout({ main: true, header: true });

    const title = elementCreate({ elem: 'h1', class: 'feed-title', text: 'Feed all posts' });
    const postsWrapper = elementCreate({ elem: 'div', class: 'feed-wrapper' });
    const paginationBlock = elementCreate({ elem: 'div', class: 'pagination' });
    const feed = elementCreate({ elem: 'div', class: 'feed-content' });
    feed.append(title, postsWrapper, paginationBlock);

    const limitButtons = elementCreate({ elem: 'div', class: 'pagination-filter_content' });
    this.limitButtons(limitButtons, postsWrapper, paginationBlock);
    const limitBlock = elementCreate({
      elem: 'div',
      class: 'pagination-filter',
      content: '<span>Limit posts</span>'
    });
    limitBlock.append(limitButtons);

    const filtersBlock = elementCreate({
      elem: 'div',
      class: 'feed-filters',
      content: '<h2>Filters</h2>'
    });
    filtersBlock.append(limitBlock);
    for (const { text, title: titleText, filter } of FILTER_BUTTONS) {
      const button = elementCreate({ elem: 'div', class: 'btn, btn-filter', text });
      button.addEventListener('click', () => {
        FiltersPost.titleFilter(title, titleText, filter);
        this.refresh(postsWrapper, paginationBlock);
      });
      filtersBlock.append(button);
    }

    const sidebar = elementCreate({
      elem: 'div',
      class: 'feed-filter',
      content: '<a href="/#post" class="btn btn_link">New Post</a>'
    });
    sidebar.append(filtersBlock);

    const wrapper = elementCreate({ elem: 'div', class: 'feed' });
    wrapper.append(feed, sidebar);

    this.bindPostEvents(postsWrapper);
    this.refresh(postsWrapper, paginationBlock);
    return wrapper;
  }
}

export const postFeed = new FeedView();

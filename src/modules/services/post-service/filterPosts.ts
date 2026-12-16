import type { FeedPost, PostFilter } from '../../../types.ts';
import { DataService } from '../dataService.ts';

type FilterQuery = (page: number, limit: number) => Promise<FeedPost[]>;

const QUERIES: Record<PostFilter, FilterQuery> = {
  myPosts: (page, limit) =>
    DataService.filterPostsId(DataService.requireCurrent()._id, page, limit),
  newPosts: (page, limit) => DataService.filterDatePosts(page, limit, 'newest'),
  oldPosts: (page, limit) => DataService.filterDatePosts(page, limit, 'oldest')
};

export const FiltersPost = {
  titleFilter: (title: HTMLElement, titleText: string, filter: PostFilter): void => {
    DataService.resetCurrentPagePosts();
    DataService.installFilterPosts(filter);
    title.textContent = titleText;
  },
  filterData: (filter: PostFilter, currentPage: number, limit: number): Promise<FeedPost[]> =>
    QUERIES[filter](currentPage, limit),
  counterPosts: (filter: PostFilter): Promise<number> =>
    filter === 'myPosts'
      ? DataService.countMyPosts(DataService.requireCurrent()._id)
      : DataService.countPosts()
};

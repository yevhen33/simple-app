import { PostService } from './postService.ts';

/** Edit and delete buttons on the post cards inside `root` (rendered only for their owner). */
export function bindPostEvents(root: HTMLElement): void {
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

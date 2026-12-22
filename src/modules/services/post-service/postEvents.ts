import { reportActionError } from '../../helper/utils/toast.ts';
import { PostService } from './postService.ts';

/**
 * Delete buttons on the post cards inside `root` (editing is a plain link).
 * `onDeleted` runs after a card was removed.
 */
export function bindPostEvents(root: HTMLElement, onDeleted?: () => void): void {
  root.addEventListener('click', e => {
    // The click lands on the icon inside the button
    const button =
      e.target instanceof Element
        ? e.target.closest<HTMLButtonElement>('button[data-event="post-delete"]')
        : null;
    const post = button?.dataset.post;
    if (!button || !post) return;

    const card = button.closest('.feed-post');
    button.disabled = true;
    PostService.postDelete(post)
      .then(() => {
        card?.remove();
        onDeleted?.();
      })
      .catch((err: unknown) => {
        button.disabled = false;
        reportActionError('Deleting the post', err);
      });
  });
}

import type { Comment, CommentWithAuthor } from '../../types.ts';
import { elementCreate } from '../helper/utils/elementCreate.ts';
import { reportActionError } from '../helper/utils/toast.ts';
import { commentFormEditView } from '../views/templates/comment-templates/commentFormEditView.ts';
import { DataService } from './dataService.ts';
import { PostService, setLiked } from './post-service/postService.ts';

export const CommentService = {
  counterLikesComment: (parent: HTMLElement, likes: string[], id: string): void => {
    const element = parent.querySelector<HTMLElement>('.comment-bottom_like_counter');
    const amount = likes.length;

    if (!amount) {
      element?.remove();
      return;
    }
    if (element) {
      element.textContent = `Likes: ${amount}`;
      return;
    }

    const counter = elementCreate({
      elem: 'button',
      class: 'comment-bottom_like_counter',
      text: `Likes: ${amount}`
    });
    counter.type = 'button';
    counter.setAttribute('aria-haspopup', 'dialog');
    counter.addEventListener('click', () => {
      DataService.likesCommentID(id)
        .then(comment =>
          PostService.showLikes(counter, '.comment-bottom', comment.likes, 'Users like comment')
        )
        .catch((err: unknown) => reportActionError('Loading likes', err));
    });
    parent.append(counter);
  },

  addLikeBlock: (comment: Pick<Comment, '_id' | 'likes'>, userID: string): HTMLElement => {
    const likeBlock = elementCreate({ elem: 'div', class: 'comment-bottom_like' });
    const liked = comment.likes.includes(userID);
    const like = elementCreate({
      elem: 'button',
      class: `comment-bottom_like_img, ${liked ? 'like' : 'not'}`
    });
    like.type = 'button';
    like.setAttribute('aria-label', 'Like comment');
    like.setAttribute('aria-pressed', String(liked));

    like.addEventListener('click', async () => {
      const wasLiked = like.classList.contains('like');
      setLiked(like, !wasLiked);
      try {
        const likes = await DataService.updateCommentLikes(comment._id, !wasLiked);
        CommentService.counterLikesComment(likeBlock, likes, comment._id);
      } catch (err) {
        setLiked(like, wasLiked);
        reportActionError('Comment like', err);
      }
    });
    likeBlock.append(like);
    CommentService.counterLikesComment(likeBlock, comment.likes, comment._id);

    return likeBlock;
  },

  /** The server also removes the replies of a top-level comment. */
  deleteComment: (comment: Pick<CommentWithAuthor, '_id'>) =>
    DataService.deleteComment(comment._id),

  editContentComment: async (
    element: HTMLElement,
    id: string,
    parentSelector: string,
    formSelector: string,
    textSelector: string
  ): Promise<void> => {
    const parent = element.closest(parentSelector);
    const editBlock = parent?.querySelector(formSelector);
    const textEdit = parent?.querySelector(textSelector);
    if (!editBlock || !textEdit) return;

    if (editBlock.classList.contains('active')) {
      editBlock.classList.remove('active');
      editBlock.replaceChildren();
      return;
    }

    const comment = await DataService.findCommentID(id);
    if (!comment) return;
    const editForm = commentFormEditView(comment);
    editBlock.append(editForm);
    editBlock.classList.add('active');
    editForm.querySelector('textarea')?.focus();
    editForm.addEventListener('comment-edited', e => {
      textEdit.textContent = (e as CustomEvent<string>).detail;
      editBlock.classList.remove('active');
      editBlock.replaceChildren();
      element.focus();
    });
  }
};

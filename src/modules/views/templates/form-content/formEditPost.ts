import { LIMITS } from '../../../helper/variables.ts';
import type { Post } from '../../../../types.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';

export function editPostContent(post: Pick<Post, 'title' | 'description' | 'imageSrc'>): string {
  return `
    <div class="form-foto form-input">
      <div class="form-foto_title">Upload new photo for post<br><span>(.jpg, .png, .webp)</span></div>
      <div class="form-foto_post"><img src="${escapeHtml(post.imageSrc)}" alt="Post photo"/></div>
      <input type="file" name="photo" accept=".jpg, .jpeg, .png, .webp" data-validate="maxSizeNotSure">
      <div class="form-foto_text">Upload photo. Drag and drop a file into this area</div>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="title">Title post:</label>
      <textarea name="title" id="title" maxlength="${LIMITS.title}" placeholder="Enter post title...">${escapeHtml(post.title)}</textarea>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="description">Content post:</label>
      <textarea name="description" id="description" maxlength="${LIMITS.description}" placeholder="Content post..." class="big">${escapeHtml(post.description)}</textarea>
      <div class="input-error">Incorrect filing</div>
    </div>
  `;
}

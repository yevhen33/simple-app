import { LIMITS } from '../../../helper/variables.ts';
import type { Post } from '../../../../types.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';

export function editPostContent(post: Post): string {
  return `
    <div class="form-foto form-input">
      <div class="form-foto_title">Upload new photo for post<br><span>(.jpg, .png, .webp)</span></div>
      <div class="form-foto_post"><img src="${escapeHtml(post.imageSrc)}" alt="Post photo"/></div>
      <input type="file" name="foto" accept=".jpg, .jpeg, .png, .webp" data-validate="maxSizeNotSure">
      <div class="form-foto_text">Upload photo. Drag and drop a file into this area</div>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="titlePost">Title post:</label>
      <textarea name="titlePost" id="titlePost" maxlength="${LIMITS.titlePost}" placeholder="Enter post title...">${escapeHtml(post.titlePost)}</textarea>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="descriptionPost">Content post:</label>
      <textarea name="descriptionPost" id="descriptionPost" maxlength="${LIMITS.descriptionPost}" placeholder="Content post..." class="big">${escapeHtml(post.descriptionPost)}</textarea>
      <div class="input-error">Incorrect filing</div>
    </div>
  `;
}

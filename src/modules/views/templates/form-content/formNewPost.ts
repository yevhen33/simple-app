import { LIMITS } from '../../../helper/variables.ts';
export function postContent(): string {
  return `
    <div class="form-foto form-input">
      <div class="form-foto_title">Upload photo for post<br><span>(.jpg, .png, .webp)</span></div>
      <div class="form-foto_post"><img src="./img/no-photo.png" alt="Post photo"/></div>
      <input type="file" name="foto" accept=".jpg, .jpeg, .png, .webp" data-validate="maxSize">
      <div class="form-foto_text">Upload photo. Drag and drop a file into this area</div>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="titlePost">Title post:</label>
      <textarea name="titlePost" id="titlePost" maxlength="${LIMITS.titlePost}" placeholder="Enter post title..."></textarea>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="descriptionPost">Content post:</label>
      <textarea name="descriptionPost" id="descriptionPost" maxlength="${LIMITS.descriptionPost}" placeholder="Content post..." class="big"></textarea>
      <div class="input-error">Incorrect filing</div>
    </div>
  `;
}

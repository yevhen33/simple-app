import type { User } from '../../../../types.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { LIMITS, NO_PHOTO } from '../../../helper/variables.ts';

export function changeContent(user: User): string {
  const img = escapeHtml(user.photo || NO_PHOTO);
  return `
    <div class="form-foto">
      <div class="form-foto_title">Upload profile photo<br><span>(.jpg, .png, .webp)</span></div>
      <div class="form-foto_btn"><img src="${img}" alt="Profile photo"/></div>
      <input type="file" name="photo" accept=".jpg, .jpeg, .png, .webp">
      <div class="form-foto_text">Change photo. Drag and drop a file into this area</div>
    </div>
    <div class="form-input">
      <label for="name">Name:</label>
      <input type="text" name="name" id="name" placeholder="Name" maxlength="${LIMITS.name}" data-validate="required, min" value="${escapeHtml(user.name)}">
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="currentPassword">Current password:</label>
      <input type="password" name="currentPassword" id="currentPassword" placeholder="Needed to change the password" autocomplete="current-password" data-validate="currentPassword">
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="password">New password:</label>
      <input type="password" name="password" id="password" placeholder="Leave empty to keep" autocomplete="new-password" data-validate="optionalPassword">
      <i class="eye" id="togglePassword"><img src="./img/eye.png" alt="Show password"/></i>
      <div class="input-error">Incorrect filing</div>
    </div>
    <div class="form-input">
      <label for="confirm">Repeat password:</label>
      <input type="password" id="confirm" placeholder="Confirm new password" autocomplete="new-password" data-validate="confirm">
      <div class="input-error">Incorrect filing</div>
    </div>`;
}

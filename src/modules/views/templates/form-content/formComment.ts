import { LIMITS } from '../../../helper/variables.ts';
export function formComment(): string {
  return `
    <div class="form-input">
      <textarea name="content" maxlength="${LIMITS.comment}" placeholder="Enter your comment..." aria-label="Comment" data-validate="comment"></textarea>
      <div class="input-error">Incorrect filing</div>
    </div>`;
}

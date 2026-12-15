import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';

export function formEditComment(content: string): string {
  return `
    <div class="form-input">
      <textarea name="content" placeholder="Enter your comment..." aria-label="Comment" data-validate="comment">${escapeHtml(content)}</textarea>
      <div class="input-error">Incorrect filing</div>
    </div>`;
}

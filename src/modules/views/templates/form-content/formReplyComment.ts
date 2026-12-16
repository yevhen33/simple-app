import { LIMITS } from '../../../helper/variables.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';

export function formReplyComment(author: string): string {
  return `
    <div class="form-input">
      <textarea name="content" maxlength="${LIMITS.comment}" placeholder="Reply @${escapeHtml(author)}" aria-label="Reply" data-validate="comment"></textarea>
      <div class="input-error">Incorrect filing</div>
    </div>`;
}

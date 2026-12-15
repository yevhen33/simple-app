export function formComment(): string {
  return `
    <div class="form-input">
      <textarea name="content" placeholder="Enter your comment..." aria-label="Comment" data-validate="comment"></textarea>
      <div class="input-error">Incorrect filing</div>
    </div>`;
}

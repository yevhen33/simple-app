import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedPost, Report } from '../../../types.ts';
import { moderationPage } from '../../views/models/pages/moderationView.ts';
import { feedPosts } from '../../views/templates/feedPostsPage.ts';
import { ApiError, DataService } from '../dataService.ts';
import { PostService } from '../post-service/postService.ts';
import { canRemove, reportButton } from './reportButton.ts';

const signIn = (isModerator = false) =>
  DataService.installCurrentUser({
    _id: 'u1',
    login: 'ann@example.com',
    name: 'Ann',
    photo: '',
    isModerator
  });

const post = (userId: string): FeedPost => ({
  _id: 'p1',
  title: 'T',
  description: '',
  imageSrc: 'p.png',
  created: '2026-01-01T00:00:00.000Z',
  user: { _id: userId, name: 'Bob' },
  likes: []
});

const report = (overrides: Partial<Report> = {}): Report => ({
  _id: 'r1',
  targetType: 'comment',
  target: 'c1',
  reason: '<b>rude</b>',
  created: '2026-01-01T00:00:00.000Z',
  reporter: { _id: 'u3', name: 'Cid' },
  content: { text: 'you fool', author: { _id: 'u2', name: 'Bob' }, link: '#comments:p1' },
  ...overrides
});

beforeEach(() => {
  document.body.innerHTML = '<header></header><main id="root"></main>';
  vi.spyOn(DataService, 'countCommentsPost').mockResolvedValue(0);
});
afterEach(() => vi.restoreAllMocks());

describe('reportButton', () => {
  it('sends the reason and says it was reported', async () => {
    signIn();
    vi.spyOn(window, 'prompt').mockReturnValue('  spam  ');
    const send = vi.spyOn(DataService, 'report').mockResolvedValue({ _id: 'r1' });
    const button = reportButton('post', 'p1');

    button.click();

    expect(send).toHaveBeenCalledWith('post', 'p1', 'spam');
    await vi.waitFor(() => expect(button.textContent).toBe('Reported'));
    expect(button.disabled).toBe(true);
  });

  it('does nothing when the prompt is cancelled or empty', () => {
    const send = vi.spyOn(DataService, 'report');
    vi.spyOn(window, 'prompt').mockReturnValueOnce(null).mockReturnValueOnce('   ');
    const button = reportButton('comment', 'c1');
    button.click();
    button.click();
    expect(send).not.toHaveBeenCalled();
  });

  it('says so when it was already reported, and lets you retry other failures', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('spam');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(DataService, 'report')
      .mockRejectedValueOnce(new ApiError(500, 'boom'))
      .mockRejectedValueOnce(new ApiError(409, 'You have already reported this'));
    const button = reportButton('post', 'p1');

    button.click();
    await vi.waitFor(() => expect(button.textContent).toBe('Report failed, try again'));
    expect(button.disabled).toBe(false);

    button.click();
    await vi.waitFor(() => expect(button.textContent).toBe('Already reported'));
  });
});

describe('who can remove content', () => {
  it('the author and moderators', () => {
    signIn();
    expect(canRemove('u1')).toBe(true);
    expect(canRemove('u2')).toBe(false);
    signIn(true);
    expect(canRemove('u2')).toBe(true);
  });

  it("a moderator gets delete, not edit, on someone else's post; others get Report", async () => {
    signIn(true);
    const asModerator = await feedPosts(post('u2'), DataService, PostService);
    expect(asModerator.querySelector('[data-event=post-delete]')).not.toBeNull();
    expect(asModerator.querySelector('[data-event=post-edit]')).toBeNull();
    expect(asModerator.querySelector('.report-btn')).not.toBeNull();

    signIn();
    const asUser = await feedPosts(post('u2'), DataService, PostService);
    expect(asUser.querySelector('[data-event=post-delete]')).toBeNull();
    expect(asUser.querySelector('.report-btn')).not.toBeNull();

    const own = await feedPosts(post('u1'), DataService, PostService);
    expect(own.querySelector('[data-event=post-edit]')).not.toBeNull();
    expect(own.querySelector('.report-btn')).toBeNull();
  });
});

describe('moderation page', () => {
  it('is a 404 for everyone but moderators', async () => {
    signIn();
    const page = await moderationPage.render();
    expect(page.textContent).toContain('Page not found');
  });

  it('lists reports, escaped, with the content and its author', async () => {
    signIn(true);
    vi.spyOn(DataService, 'getReports').mockResolvedValue([report()]);
    const page = await moderationPage.render();

    expect(page.querySelector('.report-reason')?.textContent).toBe('<b>rude</b>');
    expect(page.querySelector('.report-text')?.textContent).toBe('you fool');
    expect(page.querySelector('a[href="#comments:p1"]')).not.toBeNull();
    expect(page.querySelector('a[href="#user:u2"]')?.textContent).toBe('Bob');
  });

  it('deletes the reported content or dismisses the report', async () => {
    signIn(true);
    vi.spyOn(DataService, 'getReports').mockResolvedValue([
      report(),
      report({ _id: 'r2', targetType: 'post', target: 'p9' })
    ]);
    const removeComment = vi.spyOn(DataService, 'deleteComment').mockResolvedValue(null);
    const close = vi.spyOn(DataService, 'closeReport').mockResolvedValue({ status: 'closed' });
    const page = await moderationPage.render();
    const [first, second] = page.querySelectorAll<HTMLElement>('.report');

    first?.querySelector<HTMLButtonElement>('.btn-danger')?.click();
    await vi.waitFor(() => expect(first?.textContent).toContain('Comment deleted.'));
    expect(removeComment).toHaveBeenCalledWith('c1');

    const buttons = second?.querySelectorAll<HTMLButtonElement>('button');
    expect(buttons?.[0]?.textContent).toBe('Delete post');
    buttons?.[1]?.click();
    await vi.waitFor(() => expect(second?.textContent).toContain('Report dismissed.'));
    expect(close).toHaveBeenCalledWith('r2');
  });

  it('says when there is nothing to review, and when content is already gone', async () => {
    signIn(true);
    vi.spyOn(DataService, 'getReports').mockResolvedValueOnce([]);
    expect((await moderationPage.render()).textContent).toContain('No open reports.');

    vi.spyOn(DataService, 'getReports').mockResolvedValueOnce([report({ content: null })]);
    const page = await moderationPage.render();
    expect(page.textContent).toContain('no longer exists');
    expect(page.querySelector('.btn-danger')).toBeNull();
  });
});

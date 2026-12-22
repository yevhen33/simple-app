import path from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { lastEmailedLink, MODERATOR_LOGIN } from './outbox.ts';

const PHOTO = path.join(import.meta.dirname, 'photo.png');
const PASSWORD = 'secret123';

/** A login nobody else in this run uses, so tests don't depend on each other. */
function uniqueLogin(name: string): string {
  return `${name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

async function signUp(page: Page, login: string, name: string): Promise<void> {
  await page.goto('/#register');
  const form = page.locator('form#user-register');
  await form.locator('input[name=login]').fill(login);
  await form.locator('input[name=name]').fill(name);
  await form.locator('input[name=password]').fill(PASSWORD);
  await form.locator('input[data-validate*=confirm]').fill(PASSWORD);
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(page).toHaveURL(/#login$/);
}

async function logIn(page: Page, login: string): Promise<void> {
  await page.goto('/#login');
  const form = page.locator('form#user-login');
  await form.locator('input[name=login]').fill(login);
  await form.locator('input[name=password]').fill(PASSWORD);
  await form.locator('button.btn').click();
  await expect(page).toHaveURL(/#\/$/);
}

/** Opens the link from the confirmation email, as the user would from their inbox. */
async function confirmEmail(page: Page, login: string): Promise<void> {
  let link: string | null = null;
  await expect.poll(async () => (link = await lastEmailedLink(login, 'confirm'))).not.toBeNull();
  await page.goto(`/${link}`);
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
}

/** A signed-in, confirmed user in a browser context of their own (own cookies, own camera). */
async function newUser(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const login = uniqueLogin(name);
  await signUp(page, login, name);
  await logIn(page, login);
  await confirmEmail(page, login);
  await page.goto('/#/');
  return page;
}

test('a new account confirms its email before posting', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const login = uniqueLogin('Una');
  await signUp(page, login, 'Una');
  await logIn(page, login);

  const banner = page.getByRole('region', { name: 'Email confirmation' });
  await expect(banner).toContainText(login);
  await page.goto('/#post');
  const form = page.locator('form');
  await form.locator('[name=title]').fill('Too early');
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(form.locator('.form-error')).toHaveText(/Confirm your email first/);

  await confirmEmail(page, login);
  await page.goto('/#feed');
  await expect(banner).toHaveCount(0);
});

test('sign up, log in, post, like and comment', async ({ browser }) => {
  const page = await newUser(browser, 'Ann');

  await page.goto('/#post');
  const form = page.locator('form');
  await form.locator('[name=title]').fill('My first post');
  await form.locator('[name=description]').fill('Written by the e2e test');
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(page).toHaveURL(/#feed$/);

  const post = page.locator('.feed-post', { hasText: 'My first post' });
  await expect(post).toBeVisible();
  await expect(post.locator('.feed-img img')).toHaveJSProperty('complete', true);

  await post.locator('.feed-post_like').click();
  await expect(post.locator('.likes-counter')).toHaveText('1');
  await post.locator('.feed-post_like').click();
  await expect(post.locator('.likes-counter')).toHaveText('0');

  await post.locator('.feed-post_comment').click();
  await expect(page).toHaveURL(/#comments:/);
  await page.locator('form [name=content]').fill('Nice photo');
  await page.locator('form button.btn').click();
  await expect(page.locator('.comment-elem_text', { hasText: 'Nice photo' })).toBeVisible();

  // Still there after a reload: it was saved, not only drawn
  await page.reload();
  await expect(page.locator('.comment-elem_text', { hasText: 'Nice photo' })).toBeVisible();
});

/** Presses Tab until `target` has focus, as a keyboard user would reach it. */
async function tabTo(page: Page, target: Locator, maxPresses = 80): Promise<void> {
  for (let i = 0; i < maxPresses; i++) {
    if (await target.evaluate(el => el.matches(':focus'))) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

test('likes a post and opens its comments with the keyboard only', async ({ browser }) => {
  const page = await newUser(browser, 'Kim');
  const title = `Keyboard post ${Date.now()}`;
  await page.goto('/#post');
  const form = page.locator('form');
  await form.locator('[name=title]').fill(title);
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(page).toHaveURL(/#feed$/);

  const post = page.locator('.feed-post', { hasText: title });
  const like = post.getByRole('button', { name: 'Like', exact: true });
  await tabTo(page, like);
  await page.keyboard.press('Enter');
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(post.locator('.likes-counter')).toHaveText('1');

  const likes = post.getByRole('button', { name: 'Like: 1' });
  await tabTo(page, likes);
  await page.keyboard.press('Space');
  const dialog = page.getByRole('dialog', { name: 'Users like post' });
  await expect(dialog).toContainText('Kim');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(likes).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  await expect(post.getByRole('link', { name: 'Comments' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#comments:/);
});

test("opens another user's profile from the feed", async ({ browser }) => {
  const ann = await newUser(browser, 'Ann');
  const title = `Ann's post ${Date.now()}`;
  await ann.goto('/#post');
  const form = ann.locator('form');
  await form.locator('[name=title]').fill(title);
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(ann).toHaveURL(/#feed$/);

  const bob = await newUser(browser, 'Bob');
  await bob.goto('/#feed');
  const post = bob.locator('.feed-post', { hasText: title });
  await post.getByRole('link', { name: 'Ann' }).click();

  await expect(bob).toHaveURL(/#user:/);
  await expect(bob.getByRole('heading', { level: 1, name: 'Ann' })).toBeVisible();
  await expect(bob.locator('.feed-post', { hasText: title })).toBeVisible();
  // Not Bob's post: no edit or delete
  await expect(bob.locator('[data-event=post-delete]')).toHaveCount(0);
});

/** The one moderator; signed up by whichever test needs it first, against the same server. */
async function moderator(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const registered = await page.request.post('/api/users', {
    multipart: { login: MODERATOR_LOGIN, name: 'Mod', password: PASSWORD }
  });
  expect([201, 409]).toContain(registered.status());
  await logIn(page, MODERATOR_LOGIN);
  if (registered.status() === 201) await confirmEmail(page, MODERATOR_LOGIN);
  return page;
}

test('a reported post is removed by a moderator', async ({ browser }) => {
  const ann = await newUser(browser, 'Ann');
  const title = `Spam ${Date.now()}`;
  await ann.goto('/#post');
  const form = ann.locator('form');
  await form.locator('[name=title]').fill(title);
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(ann).toHaveURL(/#feed$/);

  const bob = await newUser(browser, 'Bob');
  await bob.goto('/#feed');
  await expect(bob.locator('#nav-moderation')).toBeHidden();
  const post = bob.locator('.feed-post', { hasText: title });
  bob.once('dialog', dialog => dialog.accept('Selling things'));
  await post.getByRole('button', { name: 'Report' }).click();
  await expect(post.getByRole('button', { name: 'Reported' })).toBeDisabled();

  const mod = await moderator(browser);
  await mod.locator('#nav-moderation').click();
  const report = mod.locator('.report', { hasText: title });
  await expect(report).toContainText('Selling things');
  await report.getByRole('button', { name: 'Delete post' }).click();
  await expect(report).toContainText('Post deleted.');

  // Ann is still on the feed: load it again
  await ann.reload();
  await expect(ann.locator('.feed-post', { hasText: title })).toHaveCount(0);
});

test('a like reaches the author live as a notification', async ({ browser }) => {
  const ann = await newUser(browser, 'Ann');
  const title = `Liked ${Date.now()}`;
  await ann.goto('/#post');
  const form = ann.locator('form');
  await form.locator('[name=title]').fill(title);
  await form.locator('input[name=photo]').setInputFiles(PHOTO);
  await form.locator('button.btn').click();
  await expect(ann).toHaveURL(/#feed$/);
  const bell = ann.locator('#nav-notifications');
  await expect(bell.locator('.bell-count')).toBeHidden();

  const bob = await newUser(browser, 'Bob');
  await bob.goto('/#feed');
  await bob.locator('.feed-post', { hasText: title }).locator('.feed-post_like').click();

  // Ann did not reload: the count arrives over the socket
  await expect(bell.locator('.bell-count')).toHaveText('1');
  await bell.click();
  await expect(ann.locator('.notification').first()).toContainText('Bob liked your post');
  await expect(bell.locator('.bell-count')).toBeHidden();
});

test('two users chat and see each other on video', async ({ browser }) => {
  const ann = await newUser(browser, 'Ann');
  const bob = await newUser(browser, 'Bob');

  await ann.goto('/#chat');
  await bob.goto('/#chat');
  // The history keeps messages of earlier runs against the same server
  const toBob = `Hi Bob ${Date.now()}`;
  const toAnn = `Hi Ann ${Date.now()}`;

  await ann.locator('form#chat input[name=message]').fill(toBob);
  await ann.locator('form#chat button.btn').click();
  await expect(bob.locator('.chat-message_text', { hasText: toBob })).toBeVisible();

  await bob.locator('form#chat input[name=message]').fill(toAnn);
  await bob.locator('form#chat button.btn').click();
  await expect(ann.locator('.chat-message_text', { hasText: toAnn })).toBeVisible();

  // Both messages come back from the history after a reload, once each
  await ann.reload();
  await expect(ann.locator('.chat-message_text', { hasText: toBob })).toHaveCount(1);
  await expect(ann.locator('.chat-message_text', { hasText: toAnn })).toHaveCount(1);

  // Own camera plus the other person's stream
  for (const page of [ann, bob]) {
    await expect(page.locator('.video video')).toHaveCount(2, { timeout: 20_000 });
  }

  // Ann joined last, so she answered Bob's call; his picture goes away when his tab closes
  await bob.close();
  await expect(ann.locator('.video video')).toHaveCount(1, { timeout: 4_000 });
});

test('signed out, the header offers only the theme toggle, and it works', async ({ page }) => {
  // Nothing is loaded from other sites (the font is served by the app, #76)
  const foreign: string[] = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://localhost:5077/')) foreign.push(request.url());
  });
  await page.goto('/#login');
  await expect(page.locator('form#user-login')).toBeVisible();
  // Runs in the browser; the e2e tsconfig has no DOM types
  const fontLoaded = await page.evaluate("document.fonts.check('600 16px Montserrat')");
  expect(fontLoaded).toBe(true);
  expect(foreign).toEqual([]);

  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.locator('#exit-btn')).toBeHidden();
  await expect(page.locator('#nav-notifications')).toBeHidden();

  await page.locator('#theme-btn').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  // Tab goes from the toggle into the form, never to controls nobody can see
  await page.locator('#theme-btn').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('form#user-login input[name=login]')).toBeFocused();
  // The login form is not covered: its first field takes a click
  await page.locator('form#user-login input[name=login]').click();
});

test('the confirmation page keeps the full header for a signed-in user', async ({ browser }) => {
  const page = await newUser(browser, 'Di');
  await page.goto('/#confirm:not-a-real-token');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Post Feed' })
    .click();
  await expect(page).toHaveURL(/#feed$/);
});

test('the theme toggle cycles and survives a reload', async ({ browser }) => {
  const page = await newUser(browser, 'Cy');
  const html = page.locator('html');
  const button = page.locator('#theme-btn');
  await expect(html).toHaveAttribute('data-theme', 'system');

  await button.click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await button.click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(button).toHaveAttribute('aria-label', /Theme: Dark/);

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

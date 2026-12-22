import type { CurrentUser } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { ApiError, DataService } from '../../services/dataService.ts';

/**
 * Asks the server again instead of assuming: confirming may also bring moderator rights,
 * and the opened link may belong to another account than the signed-in one.
 */
async function reloadCurrentUser(): Promise<void> {
  try {
    const user = await DataService.loadCurrentUser();
    if (user) DataService.installCurrentUser(user);
  } catch (err) {
    // The confirmation itself worked; the next page load catches up
    console.error('Reloading the current user failed', err);
  }
}

/** On every page while the signed-in user's address is not confirmed; empty otherwise. */
export function confirmBanner(user: CurrentUser | null): HTMLElement[] {
  if (!user || user.emailVerified !== false) return [];
  const banner = elementCreate({ elem: 'div', class: 'confirm-banner' });
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Email confirmation');
  banner.innerHTML = `
    <p>Confirm your email to post, comment, like and chat: we sent a link to <b>${escapeHtml(user.login)}</b>.
      Accounts not confirmed within 7 days are deleted.</p>
    <button type="button" class="confirm-banner_resend">Send it again</button>
    <p class="confirm-banner_status" role="status"></p>`;

  const button = banner.querySelector('button');
  const status = banner.querySelector('.confirm-banner_status');
  button?.addEventListener('click', async () => {
    if (!status) return;
    button.disabled = true;
    try {
      await DataService.resendConfirmation();
      status.textContent = 'Sent. Check your inbox.';
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Confirmed in another tab or device meanwhile
        await reloadCurrentUser();
        banner.remove();
        return;
      }
      status.textContent =
        err instanceof ApiError && err.status === 429
          ? 'Too many emails for now, try again later.'
          : 'Could not send the email, please try again.';
      button.disabled = false;
    }
  });
  return [banner];
}

function resultCard(title: string, text: string, href: string, action: string): HTMLElement {
  const wrapper = elementCreate({ elem: 'div', class: 'wrapper-form' });
  wrapper.innerHTML = `
    <div class="form confirm-result" role="status">
      <h1 class="form-title">${title}</h1>
      <p>${text}</p>
      <a class="btn btn_link" href="${href}">${action}</a>
    </div>`;
  return wrapper;
}

/** "#confirm:<token>": opens the emailed link, signed in or not. */
export async function confirmEmailPage(token: string): Promise<HTMLElement> {
  const user = DataService.getCurrent();
  const next = user ? '#/' : '#login';
  const action = user ? 'Go to the app' : 'Log in';
  try {
    await DataService.confirmEmail(token);
  } catch (err) {
    if (err instanceof ApiError && err.status === 400) {
      return resultCard(
        'Link expired',
        user
          ? 'This link is invalid or has expired. Use "Send it again" for a new one.'
          : 'This link is invalid or has expired. Log in to get a new one.',
        next,
        action
      );
    }
    throw err;
  }
  if (user) await reloadCurrentUser();
  return resultCard('Email confirmed', 'Thank you! Your address is confirmed.', next, action);
}

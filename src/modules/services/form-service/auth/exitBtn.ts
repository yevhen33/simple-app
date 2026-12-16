import { ApiError, DataService } from '../../dataService.ts';

export const LOGOUT_FAILED_MESSAGE =
  'Could not sign out on the server. Check your connection and try again.';

/** Signs out on the server first: the session cookie is httpOnly, so only the server can end it. */
export async function logout(): Promise<void> {
  try {
    await DataService.signOut();
  } catch (err) {
    // 401 means the session is already gone, which is what we want
    if (!(err instanceof ApiError && err.status === 401)) {
      console.error('Server logout failed', err);
      window.alert(LOGOUT_FAILED_MESSAGE);
      return;
    }
  }
  DataService.clearSession();
  window.location.hash = '#login';
}

export function exitBtn(): void {
  document.getElementById('exit-btn')?.addEventListener('click', () => void logout());
}

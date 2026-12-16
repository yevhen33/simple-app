import { DataService } from '../dataService.ts';
import { logout } from '../form-service/auth/exitBtn.ts';

/** Deletes a user with everything they own; signs out if it was the current user. */
export async function userDelete(button: HTMLElement, redirectHash: string): Promise<void> {
  const id = button.dataset.user;
  if (!id) return;
  await DataService.deleteUser(id);
  button.closest('.user')?.remove();

  if (id === DataService.getCurrent()?._id) {
    await logout();
  } else {
    window.location.hash = redirectHash;
  }
}

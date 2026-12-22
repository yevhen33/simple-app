import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataService } from '../../../services/dataService.ts';
import { currentUserPage, DELETE_ACCOUNT_QUESTION } from './userView.ts';

beforeEach(() => {
  document.body.innerHTML = '<main id="root"></main>';
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
  document.querySelector('#root')?.append(currentUserPage.render());
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const deleteButton = () => {
  const button = document.querySelector<HTMLButtonElement>('[data-event="delete"]');
  if (!button) throw new Error('No delete button');
  return button;
};

describe('deleting your account', () => {
  it('does nothing unless the question is confirmed', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deleteUser = vi.spyOn(DataService, 'deleteUser').mockResolvedValue(null);

    deleteButton().click();

    expect(confirm).toHaveBeenCalledWith(DELETE_ACCOUNT_QUESTION);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('deletes and signs out once confirmed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const deleteUser = vi.spyOn(DataService, 'deleteUser').mockResolvedValue(null);
    vi.spyOn(DataService, 'signOut').mockResolvedValue(null);

    deleteButton().click();

    expect(deleteUser).toHaveBeenCalledExactlyOnceWith('u1');
    await vi.waitFor(() => expect(DataService.getCurrent()).toBeNull());
  });

  it('says so when it fails, and can be tried again', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(DataService, 'deleteUser').mockRejectedValue(new Error('offline'));

    deleteButton().click();
    expect(deleteButton().disabled).toBe(true);

    await vi.waitFor(() =>
      expect(document.querySelector('#toast')?.textContent).toMatch(/went wrong/)
    );
    expect(deleteButton().disabled).toBe(false);
    expect(DataService.getCurrent()?._id).toBe('u1');
  });
});

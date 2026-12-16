import type { DataServiceType } from '../../services/dataService.ts';
import { BasicForm, HISTORY_BACK } from '../models/forms/baseForm.ts';
import { errorPage } from './errorPage.ts';
import { changeContent } from './form-content/formChange.ts';

export async function changeUser(userId: string, Data: DataServiceType): Promise<HTMLElement> {
  const user = await Data.findUserID(userId);
  // Only your own full profile comes back, and only your own can be changed
  if (!user || !('login' in user)) return errorPage();

  const wrapper = document.createElement('div');
  wrapper.id = 'wrapperChange';
  wrapper.classList.add('login');

  return new BasicForm({
    parent: wrapper,
    class: 'form',
    id: 'user-change',
    title: 'Change data user',
    changeText: 'Exit',
    content: changeContent(user),
    btn: 'Change',
    user: userId,
    location: HISTORY_BACK
  }).render();
}

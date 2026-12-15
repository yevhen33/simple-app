import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { BasicForm } from '../models/forms/baseForm.ts';
import { loginContent } from './form-content/formLogin.ts';

export function logPage(): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'wrapper-form' }),
    class: 'form',
    id: 'user-login',
    title: 'Sign in',
    bottonText: 'If you are not already registered, <br> please',
    changeText: 'register',
    content: loginContent,
    btn: 'Entry',
    location: '#register'
  }).render();
}

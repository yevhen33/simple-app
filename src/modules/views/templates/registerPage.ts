import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { BasicForm } from '../models/forms/baseForm.ts';
import { registerContent } from './form-content/formRegister.ts';

export function regPage(): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'wrapper-form' }),
    class: 'form',
    id: 'user-register',
    title: 'New User Registration',
    footerText: 'Already registered<br>',
    changeText: 'Log in',
    content: registerContent,
    btn: 'register',
    location: '#login'
  }).render();
}

import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { BasicForm } from '../../models/forms/baseForm.ts';
import { formChat } from '../form-content/formChat.ts';

export function chatFormView(userId: string): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'chat-form_wrapper' }),
    class: 'form-chat',
    id: 'chat',
    content: formChat(),
    btn: 'Send',
    user: userId
  }).render();
}

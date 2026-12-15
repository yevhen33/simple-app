import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { BasicForm } from '../models/forms/baseForm.ts';
import { postContent } from './form-content/formNewPost.ts';

export function postUser(): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'post', id: 'wrapperChange' }),
    class: 'form',
    id: 'new-post',
    title: 'Add a new post to the feed',
    changeText: 'Exit',
    content: postContent(),
    btn: 'Add post',
    location: '#feed'
  }).render();
}

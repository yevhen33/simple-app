import type { DataServiceType } from '../../services/dataService.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { BasicForm } from '../models/forms/baseForm.ts';
import { errorPage } from './errorPage.ts';
import { editPostContent } from './form-content/formEditPost.ts';

export async function editPostView(postId: string, Data: DataServiceType): Promise<HTMLElement> {
  const post = await Data.findPostID(postId);
  if (!post) return errorPage();

  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'post', id: 'wrapperChange' }),
    class: 'form',
    id: 'post-edit',
    title: 'Edit post content',
    changeText: 'Exit',
    content: editPostContent(post),
    btn: 'Edit',
    user: postId,
    location: '#feed'
  }).render();
}

import { postUser } from '../../templates/newPostPage.ts';
import { Base } from './baseView.ts';

export const userNewPost = new Base(postUser, { main: true, header: true });

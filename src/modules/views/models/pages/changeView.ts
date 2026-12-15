import { DataService } from '../../../services/dataService.ts';
import { changeUser } from '../../templates/changeUserPage.ts';
import { editPostView } from '../../templates/editPostView.ts';
import { Base } from './baseView.ts';

export const userChange = new Base(params => changeUser(params, DataService), {
  main: true,
  header: true
});

export const editPost = new Base(params => editPostView(params, DataService), {
  main: true,
  header: true
});

import { ERRORSFORM, FORMS } from '../../helper/variables.ts';
import { ApiError } from '../dataService.ts';
import { submitForms } from '../../helper/utils/validation.ts';
import { loginUser } from './auth/userLogin.ts';
import { requestPasswordReset, resetPassword } from './auth/passwordReset.ts';
import { createUser } from './auth/userRegister.ts';
import { chatMessage } from './chat/chatMessage.ts';
import { commentPost } from './comment/commentPost.ts';
import { editComment } from './comment/editComment.ts';
import { replyComment } from './comment/replyComment.ts';
import { showFormError } from './formFields.ts';
import { createPost } from './post/createPost.ts';
import { editPost } from './post/editPost.ts';
import { changeUser } from './user/userChange.ts';

type FormId = (typeof FORMS)[keyof typeof FORMS];
type FormAction = (form: HTMLFormElement) => void | Promise<void>;

const ACTIONS: Record<FormId, FormAction> = {
  [FORMS.login]: loginUser,
  [FORMS.register]: createUser,
  [FORMS.change]: changeUser,
  [FORMS.post]: createPost,
  [FORMS.editPost]: editPost,
  [FORMS.comment]: commentPost,
  [FORMS.editComment]: editComment,
  [FORMS.reply]: replyComment,
  [FORMS.chat]: chatMessage,
  [FORMS.forgotPassword]: requestPasswordReset,
  [FORMS.resetPassword]: resetPassword
};

function isFormId(id: string): id is FormId {
  return Object.hasOwn(ACTIONS, id);
}

export async function handleFormSubmit(e: SubmitEvent): Promise<void> {
  e.preventDefault();
  const form = e.currentTarget;
  if (!(form instanceof HTMLFormElement)) return;

  if (!submitForms(form)) {
    showFormError(form, ERRORSFORM.fildError);
    return;
  }
  if (!isFormId(form.id)) {
    showFormError(form, ERRORSFORM.something);
    return;
  }

  // Not just any button: the password toggle comes first
  const button = form.querySelector<HTMLButtonElement>('button.btn');
  if (button) button.disabled = true;
  try {
    await ACTIONS[form.id](form);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403 && err.message === 'Email not confirmed') {
      showFormError(form, ERRORSFORM.emailNotConfirmed);
      return;
    }
    if (err instanceof ApiError && err.status === 429) {
      showFormError(form, ERRORSFORM.tooOften);
      return;
    }
    console.error(`Form "${form.id}" failed`, err);
    showFormError(form, ERRORSFORM.something);
  } finally {
    if (button) button.disabled = false;
  }
}

import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { FORMS } from '../../helper/variables.ts';
import { BasicForm } from '../models/forms/baseForm.ts';

const forgotContent = `
  <div class="form-input">
    <label for="login">Login:</label>
    <input type="email" name="login" id="login" placeholder="E-mail*" autocomplete="username" data-validate="required, email">
    <div class="input-error">Enter the email you signed up with</div>
  </div>`;

const resetContent = `
  <div class="form-input">
    <label for="password">New password:</label>
    <input type="password" name="password" id="password" placeholder="min 8 characters*" autocomplete="new-password" data-validate="required, password">
    <i class="eye" id="togglePassword"><img src="./img/eye.png" alt="Show password"/></i>
    <div class="input-error">Incorrect filing</div>
  </div>
  <div class="form-input">
    <label for="confirm">Repeat password:</label>
    <input type="password" id="confirm" placeholder="Confirm password*" autocomplete="new-password" data-validate="required, confirm">
    <div class="input-error">Passwords do not match</div>
  </div>`;

export function forgotPasswordPage(): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'wrapper-form' }),
    class: 'form',
    id: FORMS.forgotPassword,
    title: 'Forgot password',
    footerText: 'Remembered it?',
    changeText: 'Log in',
    content: forgotContent,
    btn: 'Send link',
    location: '#login'
  }).render();
}

export function resetPasswordPage(): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'wrapper-form' }),
    class: 'form',
    id: FORMS.resetPassword,
    title: 'Choose a new password',
    footerText: 'Back to',
    changeText: 'Log in',
    content: resetContent,
    btn: 'Save password',
    location: '#login'
  }).render();
}

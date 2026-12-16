import { setupDropZone } from '../../../helper/utils/dragAndDrop.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { setupPasswordToggle } from '../../../helper/utils/showPassword.ts';
import { handleFormSubmit } from '../../../services/form-service/handler.ts';

/** Link target that goes back in history instead of to a fixed page. */
export const HISTORY_BACK = 'back';

export interface BasicFormOptions {
  parent: HTMLElement;
  class: string;
  id: string;
  /** Trusted markup for the fields. */
  content: string;
  btn: string;
  title?: string;
  footerText?: string;
  changeText?: string;
  /** Id of the record the form edits; read back by the submit handlers. */
  user?: string;
  location?: string;
}

export class BasicForm {
  private readonly options: BasicFormOptions;

  constructor(options: BasicFormOptions) {
    this.options = options;
  }

  render(): HTMLElement {
    const { parent, content, btn, title = '', footerText = '', changeText = '' } = this.options;
    const location = this.options.location ?? '';
    const href = location === HISTORY_BACK ? '#' : escapeHtml(location);

    parent.innerHTML = `
      <form action="#" class="${this.options.class}" id="${this.options.id}" novalidate>
        <div class="form-error">One of the fields contains an error, check the data and try again.</div>
        <div class="form-title">${title}<br><span>${escapeHtml(this.options.user ?? '')}</span></div>
        ${content}
        <button class="btn">${btn}</button>
        <div class="form-change">${footerText} <a href="${href}"><span id="exit">${changeText}</span></a></div>
      </form>`;

    const form = parent.querySelector('form');
    if (form) this.bind(form, location);
    return parent;
  }

  private bind(form: HTMLFormElement, location: string): void {
    form.addEventListener('submit', handleFormSubmit);
    form.querySelectorAll<HTMLElement>('#togglePassword').forEach(setupPasswordToggle);
    form.querySelectorAll<HTMLInputElement>('input[type="file"]').forEach(setupDropZone);
    if (location === HISTORY_BACK) {
      form.querySelector('.form-change a')?.addEventListener('click', e => {
        e.preventDefault();
        history.back();
      });
    }
  }
}

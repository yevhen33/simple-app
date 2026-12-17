import { qs } from '../../helper/utils/dom.ts';

/** The record id a form edits, rendered by BasicForm into ".form-title span". */
export function formRecordId(form: HTMLFormElement): string {
  return qs(form, '.form-title span').textContent ?? '';
}

export function formText(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value : '';
}

/** The chosen file of a file input, if the user picked one. */
export function formFile(form: HTMLFormElement, name: string): File | undefined {
  const value = new FormData(form).get(name);
  return value instanceof File && value.size > 0 ? value : undefined;
}

export function showFormError(form: HTMLFormElement, message: string): void {
  const error = form.querySelector('.form-error');
  if (!error) return;
  error.classList.remove('notice');
  error.classList.add('show');
  error.textContent = message;
}

/** A message that is not an error, in the same place (e.g. "check your inbox"). */
export function showFormNotice(form: HTMLFormElement, message: string): void {
  showFormError(form, message);
  form.querySelector('.form-error')?.classList.add('notice');
}

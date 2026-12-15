import { ERRORINPUT, VALIDATOR, isValidatorName, type FieldValue } from '../variables.ts';

type ValidatedField = HTMLInputElement | HTMLTextAreaElement;

function fieldValue(field: ValidatedField): FieldValue {
  return field instanceof HTMLInputElement && field.type === 'file'
    ? field.files?.[0]
    : field.value;
}

export function checkInputValid(field: ValidatedField, form: HTMLFormElement): boolean {
  const container = field.closest('.form-input');
  const inputError = container?.querySelector('.input-error');
  const value = fieldValue(field);
  let isValid = true;

  for (const name of (field.dataset.validate ?? '').split(',').map(item => item.trim())) {
    if (!isValidatorName(name)) continue;
    if (!VALIDATOR[name](value, form)) {
      isValid = false;
      if (inputError) inputError.textContent = ERRORINPUT[name];
    }
  }

  container?.classList.toggle('show-error', !isValid);
  return isValid;
}

/** Validates every [data-validate] field and shows the form-level error if any fails. */
export function submitForms(form: HTMLFormElement): boolean {
  const fields = form.querySelectorAll<ValidatedField>('[data-validate]');
  // Check every field (no short-circuit) so all errors are shown at once
  const isFormValid = [...fields].map(field => checkInputValid(field, form)).every(Boolean);
  form.querySelector('.form-error')?.classList.toggle('show', !isFormValid);
  return isFormValid;
}

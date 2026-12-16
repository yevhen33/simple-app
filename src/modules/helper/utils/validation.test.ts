import { describe, expect, it } from 'vitest';
import { submitForms } from './validation.ts';

function form(html: string): HTMLFormElement {
  const element = document.createElement('form');
  element.innerHTML = `<div class="form-error"></div>${html}`;
  document.body.replaceChildren(element);
  return element;
}

const field = (attrs: string) =>
  `<div class="form-input"><input ${attrs}><div class="input-error"></div></div>`;

describe('submitForms', () => {
  it('passes a valid login form', () => {
    const f = form(
      field('id="login" data-validate="required, email" value="ann@example.com"') +
        field('id="password" type="password" data-validate="required, password" value="secret123"')
    );
    expect(submitForms(f)).toBe(true);
    expect(f.querySelector('.form-error')?.classList.contains('show')).toBe(false);
  });

  it('marks every invalid field and shows the form error', () => {
    const f = form(
      field('id="login" data-validate="required, email" value="not-an-email"') +
        field('id="password" type="password" data-validate="required, password" value="123"')
    );
    expect(submitForms(f)).toBe(false);
    expect(f.querySelectorAll('.show-error')).toHaveLength(2);
    expect(f.querySelector('.form-error')?.classList.contains('show')).toBe(true);
    expect(f.querySelectorAll('.input-error')[0]?.textContent).toBe('Email is not true');
  });

  it('checks that the confirmation matches the password in the same form', () => {
    const f = form(
      field('id="password" data-validate="required, password" value="secret123"') +
        field('id="confirm" data-validate="required, confirm" value="secret124"')
    );
    expect(submitForms(f)).toBe(false);
    expect(f.querySelector('.input-error:not(:empty)')?.textContent).toBe(
      'Not identical to password'
    );
  });

  it('allows an empty optional password but not a short one', () => {
    const empty = form(field('id="password" data-validate="optionalPassword" value=""'));
    expect(submitForms(empty)).toBe(true);

    const short = form(field('id="password" data-validate="optionalPassword" value="abc"'));
    expect(submitForms(short)).toBe(false);
  });

  it('takes new passwords from 8 characters up to 72 bytes', () => {
    const check = (value: string) =>
      submitForms(form(field(`id="password" data-validate="password" value="${value}"`)));
    expect(check('seven77')).toBe(false);
    expect(check('eight888')).toBe(true);
    expect(check('x'.repeat(72))).toBe(true);
    // 37 Cyrillic letters: 37 characters, 74 bytes
    expect(check('я'.repeat(37))).toBe(false);
  });

  it('requires the current password only when a new one is set', () => {
    const current = (value: string) =>
      field(`id="currentPassword" data-validate="currentPassword" value="${value}"`);
    const keep = form(field('id="password" value=""') + current(''));
    expect(submitForms(keep)).toBe(true);

    const change = form(field('id="password" value="new-secret"') + current(''));
    expect(submitForms(change)).toBe(false);

    const confirmed = form(field('id="password" value="new-secret"') + current('old-secret'));
    expect(submitForms(confirmed)).toBe(true);
  });

  it('requires an image smaller than 1 MB for a new post', () => {
    const f = form(field('type="file" name="photo" data-validate="maxSize"'));
    const input = f.querySelector('input') as HTMLInputElement;
    expect(submitForms(f)).toBe(false);

    // jsdom has no DataTransfer, so a plain list stands in for FileList
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'a.png', { type: 'image/png' })]
    });
    expect(submitForms(f)).toBe(true);
  });
});

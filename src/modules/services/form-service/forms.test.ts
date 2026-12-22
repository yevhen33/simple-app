import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../../types.ts';
import { regPage } from '../../views/templates/registerPage.ts';
import { ERRORSFORM } from '../../helper/variables.ts';
import { ApiError, DataService } from '../dataService.ts';
import { createPost } from './post/createPost.ts';
import { editPost } from './post/editPost.ts';
import { changeUser } from './user/userChange.ts';

const ann: User = {
  _id: 'u1',
  login: 'ann@example.com',
  name: 'Ann',
  photo: '',
  gender: '',
  date: '',
  created: ''
};

/** A bare form with the given fields and the record id slot BasicForm renders. */
function formWith(fields: Record<string, string>, recordId = ''): HTMLFormElement {
  const form = document.createElement('form');
  form.innerHTML = `<div class="form-title"><span>${recordId}</span></div>`;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.name = name;
    input.id = name;
    input.value = value;
    form.append(input);
  }
  return form;
}

beforeEach(() => {
  // The signed-in user lives in module memory, so clearing localStorage is not enough
  DataService.clearSession();
  localStorage.clear();
  window.location.hash = '';
  DataService.installCurrentUser({ _id: 'u1', login: 'ann@example.com', name: 'Ann', photo: '' });
});

describe('register form', () => {
  function renderRegister() {
    const page = regPage();
    document.body.replaceChildren(page);
    const form = page.querySelector('form') as HTMLFormElement;
    const set = (selector: string, value: string) => {
      (form.querySelector(selector) as HTMLInputElement).value = value;
    };
    set('#login', 'ann@example.com');
    set('#name', 'Ann');
    set('#password', 'secret123');
    set('#confirm', 'secret123');
    (form.querySelector('#gender-male') as HTMLInputElement).checked = true;
    const submit = () => {
      form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
      return vi.waitFor(() =>
        expect(form.querySelector<HTMLButtonElement>('button.btn')?.disabled).toBe(false)
      );
    };
    return { form, submit };
  }

  it('sends the checked gender, not the last radio', async () => {
    const addNewUser = vi.spyOn(DataService, 'addNewUser').mockResolvedValue(ann);
    const { submit } = renderRegister();
    await submit();

    expect(addNewUser).toHaveBeenCalledWith(
      expect.objectContaining({ login: 'ann@example.com', gender: 'male', photo: '' })
    );
    expect(window.location.hash).toBe('#login');
  });

  it('explains a taken login', async () => {
    vi.spyOn(DataService, 'addNewUser').mockRejectedValue(new ApiError(409, 'exists'));
    const { form, submit } = renderRegister();
    await submit();

    expect(form.querySelector('.form-error')?.textContent).toBe(
      'A user with the same name already exists.'
    );
  });

  it('shows a generic error when the server fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(DataService, 'addNewUser').mockRejectedValue(new ApiError(500, 'boom'));
    const { form, submit } = renderRegister();
    await submit();

    expect(form.querySelector('.form-error')?.textContent).toBe(
      'Something went wrong. Check the data and try again!'
    );
  });
});

describe('change user form', () => {
  it('keeps the password when left empty and refreshes the stored user', async () => {
    const upDataUser = vi
      .spyOn(DataService, 'upDataUser')
      .mockResolvedValue({ ...ann, name: 'Annie' });
    await changeUser(formWith({ name: 'Annie', password: '' }, 'u1'));

    expect(upDataUser).toHaveBeenCalledWith('u1', {
      name: 'Annie',
      password: undefined,
      currentPassword: undefined,
      photo: undefined
    });
    expect(DataService.getCurrent()?.name).toBe('Annie');
    expect(window.location.hash).toBe('#current');
  });
});

describe('change user form: moderators', () => {
  it('stay moderators after editing their profile', async () => {
    DataService.installCurrentUser({ ...ann, isModerator: true });
    vi.spyOn(DataService, 'upDataUser').mockResolvedValue({ ...ann, name: 'Annie' });

    await changeUser(formWith({ name: 'Annie' }, 'u1'));

    expect(DataService.getCurrent()).toMatchObject({ name: 'Annie', isModerator: true });
  });
});

describe('change user form: password', () => {
  it('sends the current password along with a new one', async () => {
    const upDataUser = vi.spyOn(DataService, 'upDataUser').mockResolvedValue(ann);
    await changeUser(
      formWith({ name: 'Ann', currentPassword: 'old-secret', password: 'new-secret' }, 'u1')
    );

    expect(upDataUser).toHaveBeenCalledWith('u1', {
      name: 'Ann',
      password: 'new-secret',
      currentPassword: 'old-secret',
      photo: undefined
    });
  });

  it('shows an error and stays on the form when the current password is wrong', async () => {
    vi.spyOn(DataService, 'upDataUser').mockRejectedValue(new ApiError(403, 'wrong'));
    const form = formWith({ name: 'Ann', currentPassword: 'nope', password: 'new-secret' }, 'u1');
    form.insertAdjacentHTML('beforeend', '<div class="form-error"></div>');
    window.location.hash = '#change';

    await changeUser(form);

    expect(form.querySelector('.form-error')?.textContent).toBe(ERRORSFORM.wrongPassword);
    expect(window.location.hash).toBe('#change');
  });
});

describe('post forms', () => {
  it('refuses to create a post without an image', async () => {
    const addNewPost = vi.spyOn(DataService, 'addNewPost');
    await expect(createPost(formWith({ title: 'Hi' }))).rejects.toThrow('needs an image');
    expect(addNewPost).not.toHaveBeenCalled();
  });

  it('edits text without touching the image', async () => {
    const editPostData = vi.spyOn(DataService, 'editPostData').mockResolvedValue(null as never);
    await editPost(formWith({ title: 'New', description: 'Text' }, 'p1'));

    expect(editPostData).toHaveBeenCalledWith('p1', {
      title: 'New',
      description: 'Text',
      imageSrc: undefined
    });
    expect(window.location.hash).toBe('#feed');
  });
});

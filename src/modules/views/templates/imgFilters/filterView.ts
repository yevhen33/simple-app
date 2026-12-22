import type { ImageFilterName } from '../../../helper/variables.ts';
import { ApiError, type DataServiceType } from '../../../services/dataService.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { reportActionError } from '../../../helper/utils/toast.ts';

export class FilterView {
  private readonly Data: DataServiceType;
  private readonly postID: string;
  private readonly Filters: readonly ImageFilterName[];

  constructor(Data: DataServiceType, postID: string, Filters: readonly ImageFilterName[]) {
    this.Data = Data;
    this.postID = postID;
    this.Filters = Filters;
  }

  private prevPhoto(parent: HTMLElement, url: string, filter?: ImageFilterName): void {
    const filterClass = filter ?? 'hide';
    const photo = elementCreate({
      elem: 'div',
      class: `filter-photo, ${filterClass}`,
      content: `<img src="${escapeHtml(url)}" alt="Post photo">`
    });
    const actions = elementCreate({ elem: 'div', class: `filter-show, ${filterClass}` });
    const save = elementCreate({ elem: 'button', class: 'btn, btn-img', text: 'save' });
    const reset = elementCreate({ elem: 'button', class: 'btn, btn-img', text: 'reset' });
    save.type = 'button';
    reset.type = 'button';

    reset.addEventListener('click', () => {
      if (filter) photo.classList.remove(filter);
      actions.classList.add('hide');
      // The hidden button can't keep focus; go back to the filter that was previewed
      parent
        .closest('.filter-content')
        ?.querySelector<HTMLElement>(`.filter-choice_item[data-filter="${filter}"]`)
        ?.focus();
    });
    save.addEventListener('click', async () => {
      if (!filter) return;
      // Filters stack: a second click would apply it twice
      save.disabled = true;
      try {
        await this.Data.addFiltersImg(url, filter);
        window.location.reload();
      } catch (err) {
        save.disabled = false;
        reportActionError('Applying the filter', err);
      }
    });

    actions.append(save, reset);
    parent.replaceChildren(photo, actions);
  }

  /** Saved filters change the stored image; this brings back the one that was uploaded. */
  private restoreOriginal(name: string): HTMLElement {
    const wrapper = elementCreate({ elem: 'div', class: 'filter-restore' });
    const button = elementCreate({
      elem: 'button',
      class: 'btn, btn-img',
      text: 'restore original'
    });
    const status = elementCreate({ elem: 'p', class: 'filter-restore_status' });
    status.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      try {
        await this.Data.resetFiltersImg(name);
        window.location.reload();
      } catch (err) {
        status.textContent =
          err instanceof ApiError && err.status === 409
            ? 'No filter has been saved on this photo yet'
            : 'Could not restore the photo, please try again';
      }
    });
    wrapper.append(button, status);
    return wrapper;
  }

  private filtersPhoto(parent: HTMLElement, url: string): HTMLElement {
    const wrapper = elementCreate({
      elem: 'div',
      class: 'filter-choice',
      content: '<h3 class="filter-choice_title">Choose your filter</h3>'
    });

    for (const filter of this.Filters) {
      const element = elementCreate({ elem: 'div', class: 'filter-choice_wrapper' });
      const name = elementCreate({ elem: 'div', class: 'filter-choice_name', text: filter });
      const image = elementCreate({
        elem: 'button',
        class: `filter-choice_item, ${filter}`,
        content: `<img src="${escapeHtml(url)}" alt="">`
      });
      image.type = 'button';
      image.dataset.filter = filter;
      image.setAttribute('aria-label', `Preview ${filter} filter`);
      image.addEventListener('click', () => this.prevPhoto(parent, url, filter));
      element.append(name, image);
      wrapper.append(element);
    }
    return wrapper;
  }

  async render(): Promise<HTMLElement> {
    const wrapper = elementCreate({ elem: 'div', class: 'filter-content' });
    const post = await this.Data.findPostID(this.postID);
    const photoPrev = elementCreate({ elem: 'div', class: 'filter-content_photo' });
    wrapper.append(photoPrev);
    if (!post) return wrapper;

    this.prevPhoto(photoPrev, post.imageSrc);
    wrapper.append(
      this.restoreOriginal(post.imageSrc),
      this.filtersPhoto(photoPrev, post.imageSrc)
    );
    return wrapper;
  }
}

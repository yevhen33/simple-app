import { DataService } from '../../../services/dataService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { imageFilters } from '../../../helper/variables.ts';
import { FilterView } from '../../templates/imgFilters/filterView.ts';
import type { View } from './baseView.ts';

class ImgFiltersView implements View {
  async render(postId: string): Promise<HTMLElement> {
    setPageLayout({ main: true });

    const wrapper = elementCreate({ elem: 'div', class: 'filter' });
    wrapper.append(
      elementCreate({ elem: 'h1', class: 'filter-title', text: 'Add filter to photo' }),
      elementCreate({
        elem: 'a',
        class: 'filter-back',
        attName: 'href',
        att: '#feed',
        text: 'Back to feed'
      }),
      await new FilterView(DataService, postId, imageFilters).render()
    );
    return wrapper;
  }
}

export const photoFilter = new ImgFiltersView();

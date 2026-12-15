import { setPageLayout, type PageLayout } from '../../../helper/utils/dom.ts';
import { errorPage } from '../../templates/errorPage.ts';

export interface View {
  /** `params` is the part of the hash after ":", e.g. the post id in "#comments:<id>". */
  render(params: string): HTMLElement | Promise<HTMLElement>;
  /** Called when the router leaves the page, to release sockets, streams, etc. */
  destroy?(): void;
}

/** A page made of one template function plus the layout it needs. */
export class Base implements View {
  private readonly template: (params: string) => HTMLElement | Promise<HTMLElement>;
  private readonly layout: PageLayout;

  constructor(
    template: (params: string) => HTMLElement | Promise<HTMLElement>,
    layout: PageLayout = {}
  ) {
    this.template = template;
    this.layout = layout;
  }

  render(params: string): HTMLElement | Promise<HTMLElement> {
    setPageLayout(this.layout);
    return this.template(params);
  }
}

export const error = new Base(errorPage, { main: true });

/** querySelector that fails loudly instead of returning null for markup we render ourselves. */
export function qs<T extends Element = HTMLElement>(parent: ParentNode, selector: string): T {
  const element = parent.querySelector<T>(selector);
  if (!element) throw new Error(`Element not found: ${selector}`);
  return element;
}

export interface PageLayout {
  main?: boolean;
  header?: boolean;
  chats?: boolean;
}

/** Sets the root/header classes a page relies on for its layout. */
export function setPageLayout({ main = false, header = false, chats = false }: PageLayout): void {
  const root = qs(document, '#root');
  root.classList.toggle('main', main);
  root.classList.toggle('chats', chats);
  qs(document, 'header').classList.toggle('active', header);
}

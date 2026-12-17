/** querySelector that fails loudly instead of returning null for markup we render ourselves. */
export function qs<T extends Element = HTMLElement>(parent: ParentNode, selector: string): T {
  const element = parent.querySelector<T>(selector);
  if (!element) throw new Error(`Element not found: ${selector}`);
  return element;
}

export interface PageLayout {
  main?: boolean;
  chats?: boolean;
}

/** Sets the root classes a page relies on for its layout. */
export function setPageLayout({ main = false, chats = false }: PageLayout): void {
  const root = qs(document, '#root');
  root.classList.toggle('main', main);
  root.classList.toggle('chats', chats);
}

/**
 * Signed in: the whole header. Signed out: only the theme toggle; the menu and
 * account controls are hidden, so neither the mouse nor Tab can reach them.
 */
export function setHeaderSignedIn(signedIn: boolean): void {
  const header = qs(document, 'header');
  header.classList.toggle('active', signedIn);
  for (const element of header.querySelectorAll<HTMLElement>('nav, #exit-btn')) {
    element.hidden = !signedIn;
  }
}

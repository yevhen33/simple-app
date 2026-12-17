export interface ElementParams<K extends keyof HTMLElementTagNameMap> {
  elem: K;
  /** Comma-separated class list, e.g. "btn, btn-small". */
  class?: string;
  text?: string | number;
  id?: string;
  /** Trusted HTML; escape any user data with escapeHtml before passing it here. */
  content?: string;
  attName?: string;
  att?: string;
}

export function elementCreate<K extends keyof HTMLElementTagNameMap>(
  params: ElementParams<K>
): HTMLElementTagNameMap[K] {
  const element = document.createElement(params.elem);
  const classes = (params.class ?? '')
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);
  element.classList.add(...classes);
  if (params.text !== undefined) element.textContent = String(params.text);
  if (params.id) element.id = params.id;
  if (params.content) element.innerHTML = params.content;
  if (params.attName && params.att !== undefined) element.setAttribute(params.attName, params.att);
  return element;
}

/** An icon-only button: the label names the action, the image stays decorative. */
export function iconButton(className: string, label: string, src: string): HTMLButtonElement {
  const button = elementCreate({ elem: 'button', class: className });
  button.type = 'button';
  button.setAttribute('aria-label', label);
  const icon = elementCreate({ elem: 'img' });
  icon.src = src;
  icon.alt = '';
  button.append(icon);
  return button;
}

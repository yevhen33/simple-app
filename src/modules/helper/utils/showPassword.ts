const REVEAL_MS = 2000;

/** Reveals the password in the preceding input for a couple of seconds. */
export function setupPasswordToggle(toggle: HTMLElement): void {
  const input = toggle.previousElementSibling;
  if (!(input instanceof HTMLInputElement)) return;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = (visible: boolean) => {
    toggle.classList.toggle('show', visible);
    toggle.setAttribute('aria-pressed', String(visible));
  };
  const hide = () => {
    input.type = 'password';
    show(false);
  };

  toggle.addEventListener('click', () => {
    clearTimeout(timer);
    if (input.type === 'password') {
      input.type = 'text';
      show(true);
      timer = setTimeout(hide, REVEAL_MS);
    } else {
      hide();
    }
  });
}

const REVEAL_MS = 2000;

/** Reveals the password in the preceding input for a couple of seconds. */
export function setupPasswordToggle(toggle: HTMLElement): void {
  const input = toggle.previousElementSibling;
  if (!(input instanceof HTMLInputElement)) return;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hide = () => {
    input.type = 'password';
    toggle.classList.remove('show');
  };

  toggle.addEventListener('click', () => {
    clearTimeout(timer);
    if (input.type === 'password') {
      input.type = 'text';
      toggle.classList.add('show');
      timer = setTimeout(hide, REVEAL_MS);
    } else {
      hide();
    }
  });
}

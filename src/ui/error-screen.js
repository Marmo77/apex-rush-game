// @ts-check

/** @param {unknown} error */
export function formatError(error) {
  if (error instanceof Error) {
    const stack = error.stack ?? '';
    // Chrome includes the message in the stack, Firefox does not.
    return stack.includes(error.message) ? stack : `${error.name}: ${error.message}\n${stack}`;
  }
  return String(error);
}

/** Full-stage fatal error screen with a copyable log. Shows the first error only. */
export class ErrorScreen {
  /** @param {HTMLElement} element */
  constructor(element) {
    this.element = element;
    this.log = /** @type {HTMLTextAreaElement} */ (element.querySelector('[data-log]'));
    this.copy = /** @type {HTMLButtonElement} */ (element.querySelector('[data-copy]'));
    this.copy.addEventListener('click', () => this.copyLog());
    element.querySelector('[data-reload]')?.addEventListener('click', () => location.reload());
  }

  /** @param {unknown} error */
  show(error) {
    if (!this.element.hidden) return;
    this.log.value = `APEX RUSH error\n${formatError(error)}\n\n${navigator.userAgent}`;
    this.element.hidden = false;
    this.copy.focus();
  }

  copyLog() {
    // execCommand works on file:// in every browser; navigator.clipboard may be unavailable.
    this.log.select();
    const ok = document.execCommand('copy');
    this.copy.textContent = ok ? 'Copied' : 'Press Ctrl+C';
  }
}

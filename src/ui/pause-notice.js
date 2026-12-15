// @ts-check
import { PauseReason } from '../game/app.js';

/** Minimal paused state. */
export class PauseNotice {
  /** @param {HTMLElement} element @param {() => void} onResume */
  constructor(element, onResume) {
    this.element = element;
    this.title = /** @type {HTMLElement} */ (element.querySelector('[data-title]'));
    this.hint = /** @type {HTMLElement} */ (element.querySelector('[data-hint]'));
    element.addEventListener('click', onResume);
  }

  /** @param {number} mask PauseReason bits */
  show(mask) {
    const lost = (mask & PauseReason.CONTEXT) !== 0;
    this.title.textContent = lost ? 'Graphics lost' : 'Paused';
    this.hint.textContent = lost
      ? 'Restoring the graphics device…'
      : 'Press Esc or click to resume';
    this.element.hidden = mask === 0;
  }
}

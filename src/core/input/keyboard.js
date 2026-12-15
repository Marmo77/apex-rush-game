// @ts-check
import { ACTION_COUNT, DEFAULT_KEYS } from './actions.js';

/** Keyboard device. The event target is injected, so core stays free of DOM globals. */
export class Keyboard {
  /**
   * @param {EventTarget} target usually `window`
   * @param {Readonly<Record<string, number>>} [bindings]
   */
  constructor(target, bindings = DEFAULT_KEYS) {
    this.target = target;
    this.bindings = bindings;
    /** @type {Set<string>} */
    this.down = new Set();
    /** Number of physical keys currently holding each action. */
    this.held = new Uint8Array(ACTION_COUNT);
    /** Press latch: set on keydown, cleared by the consumer. Catches taps shorter than a frame. */
    this.pressed = new Uint8Array(ACTION_COUNT);
    this.onDown = this.onDown.bind(this);
    this.onUp = this.onUp.bind(this);
    target.addEventListener('keydown', this.onDown);
    target.addEventListener('keyup', this.onUp);
  }

  /** @param {Event} event */
  onDown(event) {
    const e = /** @type {KeyboardEvent} */ (event);
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    const action = this.bindings[e.code];
    if (action === undefined) return;
    e.preventDefault(); // no page scroll on Space/arrows
    if (this.down.has(e.code)) return; // auto-repeat
    this.down.add(e.code);
    this.held[action]++;
    this.pressed[action] = 1;
  }

  /** @param {Event} event */
  onUp(event) {
    const { code } = /** @type {KeyboardEvent} */ (event);
    if (this.down.delete(code)) this.held[this.bindings[code]]--;
  }

  /** Forgets everything; call on blur because keyup events are lost then. */
  release() {
    this.down.clear();
    this.held.fill(0);
    this.pressed.fill(0);
  }

  dispose() {
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp);
    this.release();
  }
}

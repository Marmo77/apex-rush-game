// @ts-check
import { ACTION_COUNT, DEFAULT_BUTTONS } from './actions.js';

const STICK_DEADZONE = 0.15;
const PRESS_THRESHOLD = 0.5;

/** Rescales so output starts at 0 right outside the deadzone. @param {number} v */
export function applyDeadzone(v) {
  const mag = Math.abs(v);
  if (!(mag > STICK_DEADZONE)) return 0;
  return Math.sign(v) * Math.min(1, (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE));
}

/** Gamepad device (standard mapping). Pads are injected by the caller via `poll`. */
export class GamepadDevice {
  constructor() {
    /** Left stick, + = left. */
    this.steer = 0;
    /** Analog value per action, 0..1. */
    this.value = new Float32Array(ACTION_COUNT);
    this.pressed = new Uint8Array(ACTION_COUNT);
    this.prevDown = new Uint8Array(DEFAULT_BUTTONS.length);
  }

  /**
   * Reads the first connected standard pad. Call once per frame.
   * @hot
   * @param {ArrayLike<Gamepad | null>} pads
   */
  poll(pads) {
    this.steer = 0;
    this.value.fill(0);
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (pad && pad.connected && pad.mapping === 'standard') {
        this.read(pad);
        return;
      }
    }
    this.prevDown.fill(0);
  }

  /** @hot @param {Gamepad} pad */
  read(pad) {
    this.steer = -applyDeadzone(pad.axes[0]);
    const n = Math.min(pad.buttons.length, DEFAULT_BUTTONS.length);
    for (let i = 0; i < n; i++) {
      const action = DEFAULT_BUTTONS[i];
      if (action < 0) continue;
      const value = pad.buttons[i].value;
      const down = value > PRESS_THRESHOLD ? 1 : 0;
      if (value > this.value[action]) this.value[action] = value;
      if (down && !this.prevDown[i]) this.pressed[action] = 1;
      this.prevDown[i] = down;
    }
  }

  /** Clears outputs; buttons still held will not re-trigger an edge. */
  release() {
    this.steer = 0;
    this.value.fill(0);
    this.pressed.fill(0);
  }
}

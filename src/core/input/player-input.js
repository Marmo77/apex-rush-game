// @ts-check
import { STEP } from '../constants.js';
import { clamp } from '../math.js';
import { Action } from './actions.js';

/** @typedef {import('./input-frame.js').InputFrame} InputFrame */

/** Merges keyboard and gamepad into the InputFrame read by each sim step. */
export class PlayerInput {
  /**
   * @param {import('./keyboard.js').Keyboard} keyboard
   * @param {import('./gamepad.js').GamepadDevice} gamepad
   * @param {number} resetHold seconds the reset control must be held
   */
  constructor(keyboard, gamepad, resetHold) {
    this.keyboard = keyboard;
    this.gamepad = gamepad;
    this.resetSteps = Math.round(resetHold / STEP);
    this.resetHeld = 0;
  }

  /**
   * Fills `frame` for the next sim step. Edges are consumed by the first step that sees them.
   * @hot
   * @param {InputFrame} frame
   */
  beginStep(frame) {
    const keys = this.keyboard.held;
    const digital = (keys[Action.STEER_LEFT] ? 1 : 0) - (keys[Action.STEER_RIGHT] ? 1 : 0);
    const pad = this.gamepad.value;
    const padSteer = this.gamepad.steer + pad[Action.STEER_LEFT] - pad[Action.STEER_RIGHT];
    frame.steer = clamp(digital + padSteer, -1, 1);
    frame.throttle = this.analog(Action.THROTTLE);
    frame.brake = this.analog(Action.BRAKE);
    frame.drift = this.analog(Action.DRIFT) > 0.5;
    frame.lookBack = this.analog(Action.LOOK_BACK) > 0.5;
    frame.item = this.consume(Action.ITEM);
    frame.camera = this.consume(Action.CAMERA);
    this.resetHeld = this.analog(Action.RESET) > 0.5 ? this.resetHeld + 1 : 0;
    frame.reset = this.resetHeld === this.resetSteps; // once per hold
  }

  /** Pause edge; read once per rendered frame, also while the sim is stopped. @hot */
  consumePause() {
    return this.consume(Action.PAUSE);
  }

  /** @hot @param {number} action */
  analog(action) {
    return this.keyboard.held[action] ? 1 : this.gamepad.value[action];
  }

  /** @hot @param {number} action */
  consume(action) {
    const hit = this.keyboard.pressed[action] === 1 || this.gamepad.pressed[action] === 1;
    this.keyboard.pressed[action] = 0;
    this.gamepad.pressed[action] = 0;
    return hit;
  }

  /** Drops latched presses (e.g. made while paused) but keeps held controls. */
  clearEdges() {
    this.keyboard.pressed.fill(0);
    this.gamepad.pressed.fill(0);
    this.resetHeld = 0;
  }

  /** Drops everything, e.g. on window blur. */
  release() {
    this.keyboard.release();
    this.gamepad.release();
    this.resetHeld = 0;
  }
}

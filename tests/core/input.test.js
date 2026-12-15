import { beforeEach, describe, expect, it } from 'vitest';
import { applyDeadzone, GamepadDevice } from '../../src/core/input/gamepad.js';
import { createInputFrame } from '../../src/core/input/input-frame.js';
import { Keyboard } from '../../src/core/input/keyboard.js';
import { PlayerInput } from '../../src/core/input/player-input.js';

let target, keyboard, pad, input, frame;

function key(type, code, mods = {}) {
  const e = Object.assign(new Event(type, { cancelable: true }), { code, ...mods });
  target.dispatchEvent(e);
  return e;
}

/** Fake standard gamepad: axes[0] = x, `down` = {buttonIndex: value}. */
function fakePad(x = 0, down = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ value: down[i] ?? 0 }));
  return { connected: true, mapping: 'standard', axes: [x, 0], buttons };
}

function step() {
  input.beginStep(frame);
  return frame;
}

beforeEach(() => {
  target = new EventTarget();
  keyboard = new Keyboard(target);
  pad = new GamepadDevice();
  input = new PlayerInput(keyboard, pad, 0.8);
  frame = createInputFrame();
});

describe('keyboard', () => {
  it('maps steering with left = +1 and cancels opposite keys', () => {
    key('keydown', 'KeyA');
    expect(step().steer).toBe(1);
    key('keydown', 'ArrowRight');
    expect(step().steer).toBe(0);
    key('keyup', 'KeyA');
    expect(step().steer).toBe(-1);
  });

  it('keeps an action held until all of its keys are released', () => {
    key('keydown', 'Space');
    key('keydown', 'ShiftLeft');
    key('keyup', 'Space');
    expect(step().drift).toBe(true);
    key('keyup', 'ShiftLeft');
    expect(step().drift).toBe(false);
  });

  it('delivers an edge to exactly one step, even for a tap between frames', () => {
    key('keydown', 'KeyE');
    key('keyup', 'KeyE');
    expect(step().item).toBe(true);
    expect(step().item).toBe(false);
  });

  it('ignores auto-repeat and browser shortcuts', () => {
    key('keydown', 'KeyE');
    step();
    key('keydown', 'KeyE');
    expect(step().item).toBe(false);
    expect(key('keydown', 'KeyR', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(keyboard.down.has('KeyR')).toBe(false);
    expect(key('keydown', 'ControlLeft', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('prevents page scrolling on game keys only', () => {
    expect(key('keydown', 'Space').defaultPrevented).toBe(true);
    expect(key('keydown', 'F5').defaultPrevented).toBe(false);
  });

  it('does not stick after blur (release)', () => {
    key('keydown', 'KeyW');
    input.release();
    expect(step().throttle).toBe(0);
    key('keyup', 'KeyW'); // late keyup must not underflow
    key('keydown', 'KeyW');
    expect(step().throttle).toBe(1);
  });

  it('stops listening after dispose', () => {
    keyboard.dispose();
    expect(key('keydown', 'Enter').defaultPrevented).toBe(false);
  });
});

describe('reset and pause', () => {
  it('fires reset once after holding for 0.8 s', () => {
    key('keydown', 'KeyR');
    const fired = [];
    for (let i = 1; i <= 300; i++) if (step().reset) fired.push(i);
    expect(fired).toEqual([96]);
  });

  it('a short press does not reset', () => {
    key('keydown', 'KeyR');
    for (let i = 0; i < 50; i++) step();
    key('keyup', 'KeyR');
    for (let i = 0; i < 60; i++) expect(step().reset).toBe(false);
  });

  it('pause is readable without sim steps and only once', () => {
    key('keydown', 'Escape');
    expect(input.consumePause()).toBe(true);
    expect(input.consumePause()).toBe(false);
  });
});

describe('gamepad', () => {
  it('applies a rescaled deadzone and the left = + convention', () => {
    expect(applyDeadzone(0.1)).toBe(0);
    expect(applyDeadzone(NaN)).toBe(0);
    expect(applyDeadzone(-1)).toBe(-1);
    pad.poll([null, fakePad(1)]);
    expect(step().steer).toBe(-1);
  });

  it('reads analog triggers and latches button edges once per press', () => {
    const held = fakePad(0, { 7: 0.4, 2: 1, 0: 1 });
    pad.poll([held]);
    expect(step().throttle).toBeCloseTo(0.4);
    expect(frame.item).toBe(true);
    expect(frame.drift).toBe(true);
    pad.poll([held]);
    expect(step().item).toBe(false);
  });

  it('does not re-trigger a button held through a pause', () => {
    const held = fakePad(0, { 9: 1 });
    pad.poll([held]);
    input.release();
    pad.poll([held]);
    expect(input.consumePause()).toBe(false);
  });

  it('goes neutral when the pad disconnects', () => {
    pad.poll([fakePad(-1, { 7: 1 })]);
    pad.poll([null]);
    expect(step()).toMatchObject({ steer: 0, throttle: 0 });
  });
});

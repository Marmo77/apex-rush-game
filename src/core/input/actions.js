// @ts-check

/** Logical actions. Devices map physical controls to these indices. */
export const Action = Object.freeze({
  STEER_LEFT: 0,
  STEER_RIGHT: 1,
  THROTTLE: 2,
  BRAKE: 3,
  DRIFT: 4,
  ITEM: 5,
  LOOK_BACK: 6,
  PAUSE: 7,
  RESET: 8,
  CAMERA: 9,
});
export const ACTION_COUNT = 10;

/**
 * Default keyboard bindings: KeyboardEvent.code -> Action.
 * Ctrl is deliberately unbound: Ctrl+W (item + throttle) would close the tab.
 * @type {Readonly<Record<string, number>>}
 */
export const DEFAULT_KEYS = Object.freeze({
  KeyA: Action.STEER_LEFT,
  ArrowLeft: Action.STEER_LEFT,
  KeyD: Action.STEER_RIGHT,
  ArrowRight: Action.STEER_RIGHT,
  KeyW: Action.THROTTLE,
  ArrowUp: Action.THROTTLE,
  KeyS: Action.BRAKE,
  ArrowDown: Action.BRAKE,
  Space: Action.DRIFT,
  ShiftLeft: Action.DRIFT,
  ShiftRight: Action.DRIFT,
  KeyE: Action.ITEM,
  Enter: Action.ITEM,
  KeyQ: Action.LOOK_BACK,
  KeyR: Action.RESET,
  KeyC: Action.CAMERA,
  Escape: Action.PAUSE,
  KeyP: Action.PAUSE,
});

/**
 * Standard-mapping gamepad button index -> Action (-1 = unbound). Triggers are read as analog.
 * A, X, LB, RB, LT, RT, Back, Start, dpad.
 */
export const DEFAULT_BUTTONS = Object.freeze([
  Action.DRIFT, // 0 A
  -1, // 1 B
  Action.ITEM, // 2 X
  Action.CAMERA, // 3 Y
  -1, // 4 LB
  Action.LOOK_BACK, // 5 RB
  Action.BRAKE, // 6 LT
  Action.THROTTLE, // 7 RT
  Action.RESET, // 8 Back
  Action.PAUSE, // 9 Start
  -1, // 10 LS
  -1, // 11 RS
  -1, // 12 dpad up
  -1, // 13 dpad down
  Action.STEER_LEFT, // 14 dpad left
  Action.STEER_RIGHT, // 15 dpad right
]);

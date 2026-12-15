// @ts-check

/**
 * Logical controls consumed by one sim step. Player and AI produce the same shape.
 * `item`, `reset`, `camera` are edges: true for exactly one step. `pause` is not here because
 * it is an application command that must also work while the simulation is stopped.
 * @typedef {{steer:number, throttle:number, brake:number, drift:boolean, item:boolean,
 *   lookBack:boolean, reset:boolean, camera:boolean}} InputFrame
 */

/** @returns {InputFrame} */
export function createInputFrame() {
  return {
    steer: 0,
    throttle: 0,
    brake: 0,
    drift: false,
    item: false,
    lookBack: false,
    reset: false,
    camera: false,
  };
}

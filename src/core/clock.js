// @ts-check
import { MAX_FRAME_DT, MAX_STEPS_PER_FRAME, STEP } from './constants.js';

/** Fixed-step accumulator. */
export class FixedClock {
  constructor() {
    this.acc = 0;
    /** Interpolation factor between the previous and the current sim state, [0, 1). */
    this.alpha = 0;
    /** Simulated time thrown away because the machine could not keep up [s]. */
    this.lostTime = 0;
  }

  /**
   * Feeds real frame time and returns how many sim steps to run now.
   * @hot
   * @param {number} rawDt seconds since the previous frame
   */
  advance(rawDt) {
    // `rawDt > 0` is also false for NaN.
    const dt = rawDt > 0 ? Math.min(rawDt, MAX_FRAME_DT) : 0;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
      this.acc -= STEP;
      steps++;
    }
    if (this.acc >= STEP) {
      this.lostTime += this.acc;
      this.acc = 0;
    }
    this.alpha = this.acc / STEP;
    return steps;
  }

  reset() {
    this.acc = 0;
    this.alpha = 0;
    this.lostTime = 0;
  }
}

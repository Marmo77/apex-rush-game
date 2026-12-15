// @ts-check
// Keeps the frame rate by lowering the 3D resolution on slower GPUs. The HUD is DOM and stays sharp.

const SCALES = [1, 0.86, 0.74, 0.64];
const WINDOW_S = 1; // measuring period
const SLOW_MS = 20.5; // below ~49 FPS: one step down
const FAST_MS = 17.4; // display-limited at 60 Hz: room to try a step up
const CALM_WINDOWS = 8; // good windows needed before a step up
const MAX_CALM = 128; // the wait doubles after every failed attempt
const HITCH_MS = 100; // tab switches and loading do not count

export class ResolutionGovernor {
  constructor() {
    this.level = 0;
    this.time = 0;
    this.frames = 0;
    this.calm = 0;
    this.needed = CALM_WINDOWS;
    this.raised = false;
  }

  get scale() {
    return SCALES[this.level];
  }

  /** @hot @param {number} frameMs @returns {boolean} whether `scale` changed */
  push(frameMs) {
    if (frameMs > HITCH_MS) return false;
    this.time += frameMs;
    this.frames++;
    if (this.time < WINDOW_S * 1000) return false;
    const mean = this.time / this.frames;
    this.time = 0;
    this.frames = 0;
    return this.decide(mean);
  }

  /** @hot @param {number} mean frame time [ms] */
  decide(mean) {
    if (mean > SLOW_MS) {
      this.calm = 0;
      if (this.raised) this.needed = Math.min(MAX_CALM, this.needed * 2);
      this.raised = false;
      if (this.level === SCALES.length - 1) return false;
      this.level++;
      return true;
    }
    this.calm = mean < FAST_MS ? this.calm + 1 : 0;
    if (this.level === 0 || this.calm < this.needed) return false;
    this.calm = 0;
    this.raised = true;
    this.level--;
    return true;
  }
}

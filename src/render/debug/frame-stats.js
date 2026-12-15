// @ts-check

const WINDOW = 240; // frames, ~4 s at 60 Hz

/** Rolling frame statistics in preallocated buffers. */
export class FrameStats {
  constructor() {
    this.frames = new Float32Array(WINDOW);
    this.sorted = new Float32Array(WINDOW);
    this.count = 0;
    this.cursor = 0;
    this.avg = 0;
    this.p95 = 0;
    /** Smoothed CPU cost [ms]. */
    this.simMs = 0;
    this.renderMs = 0;
  }

  /** @hot @param {number} frameMs @param {number} simMs @param {number} renderMs */
  push(frameMs, simMs, renderMs) {
    this.frames[this.cursor] = frameMs;
    this.cursor = (this.cursor + 1) % WINDOW;
    if (this.count < WINDOW) this.count++;
    this.simMs += (simMs - this.simMs) * 0.05;
    this.renderMs += (renderMs - this.renderMs) * 0.05;
  }

  /** Recomputes avg and p95; call a few times per second, not every frame. */
  compute() {
    if (this.count === 0) return;
    let sum = 0;
    this.sorted.fill(Infinity);
    for (let i = 0; i < this.count; i++) {
      this.sorted[i] = this.frames[i];
      sum += this.frames[i];
    }
    this.sorted.sort();
    this.avg = sum / this.count;
    this.p95 = this.sorted[Math.min(this.count - 1, Math.floor(this.count * 0.95))];
  }

  reset() {
    this.count = 0;
    this.cursor = 0;
  }
}

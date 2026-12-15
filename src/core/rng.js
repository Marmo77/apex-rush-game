// @ts-check

/** Seeded deterministic RNG (mulberry32). The only randomness source allowed in sim/. */
export class Rng {
  /** @param {number} seed 32-bit integer */
  constructor(seed) {
    /** Full generator state; copy it to save/restore a sequence. */
    this.state = seed >>> 0;
  }

  /** @param {number} seed */
  reseed(seed) {
    this.state = seed >>> 0;
  }

  /** Uniform float in [0, 1). @hot */
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [lo, hi). @param {number} lo @param {number} hi */
  range(lo, hi) {
    return lo + (hi - lo) * this.next();
  }

  /** Uniform integer in [0, n). @param {number} n */
  int(n) {
    return Math.floor(this.next() * n);
  }
}

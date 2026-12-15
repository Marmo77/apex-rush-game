// @ts-check
// Deterministic driver on the racing line. Regression yardstick for physics.
import { tuning } from '../../core/config.js';
import { clamp, wrapAngle } from '../../core/math.js';
import { maxYawRate } from '../kart/kart-physics.js';
import { createTrackSample } from '../track/query.js';

const CORNER_MARGIN = 0.92; // share of the physical corner speed
const BRAKE_SHARE = 0.6; // of full braking, used for planning
const CURVATURE_SPAN = 4; // samples on each side
const LOOK_BASE = 7; // m
const LOOK_TIME = 0.28; // s
const STEER_GAIN = 3.5;

/** Fastest steady speed for a radius: the root of yawRate(v) * radius = v. @param {number} radius */
export function cornerSpeed(radius) {
  let [lo, hi] = [1, tuning.kart.topSpeed * tuning.boost.maxMul];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (maxYawRate(mid) * radius >= mid) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Target speed per centreline sample. @param {import('../track/spec-compiler.js').Track} track */
export function buildSpeedProfile(track) {
  const { count: n, step } = track.samples;
  const p = createTrackSample();
  const points = Array.from({ length: n }, (_, i) => {
    track.sampleAt(i * step, p, track.racingLine(i * step));
    return { x: p.x, z: p.z };
  });
  const at = (/** @type {number} */ i) => points[(i + n) % n];
  const profile = Float64Array.from(points, (b, i) => {
    const a = at(i - CURVATURE_SPAN);
    const c = at(i + CURVATURE_SPAN);
    const turn = wrapAngle(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z));
    const arc = (Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(c.x - b.x, c.z - b.z)) / 2;
    return CORNER_MARGIN * cornerSpeed(arc / Math.max(Math.abs(turn), 1e-4));
  });
  // Backward pass (twice around) so that braking starts early enough.
  const gain = 2 * tuning.kart.brakeDecel * BRAKE_SHARE * step;
  for (let i = 2 * n - 1; i >= 0; i--) {
    const next = profile[(i + 1) % n];
    profile[i % n] = Math.min(profile[i % n], Math.sqrt(next * next + gain));
  }
  return profile;
}

export class GhostDriver {
  /** @param {import('../track/spec-compiler.js').Track} track */
  constructor(track) {
    this.track = track;
    this.profile = buildSpeedProfile(track);
    this.target = createTrackSample();
  }

  /** @hot @param {import('../kart/kart-state.js').KartState} k @param {import('../../core/input/input-frame.js').InputFrame} input */
  think(k, input) {
    const speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
    const s = k.track.s + LOOK_BASE + speed * LOOK_TIME;
    const p = this.track.sampleAt(s, this.target, this.track.racingLine(s));
    const error = wrapAngle(Math.atan2(k.x - p.x, k.z - p.z) - k.yaw);
    const limit = this.profile[k.track.seg];
    input.steer = clamp(error * STEER_GAIN, -1, 1);
    input.throttle = speed < limit ? 1 : 0;
    input.brake = speed > limit + 1 ? 1 : 0;
  }
}

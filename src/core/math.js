// @ts-check
// Allocation-free math helpers. Vector/quaternion functions write into `out`.

const TAU = Math.PI * 2;

/** @typedef {Float32Array | Float64Array | number[]} NumArray */

/** @param {number} v @param {number} lo @param {number} hi */
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** @param {number} v */
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** @param {number} a @param {number} b @param {number} t */
export const lerp = (a, b, t) => a + (b - a) * t;

/** @param {number} e0 @param {number} e1 @param {number} x */
export function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent exponential approach. @param {number} a @param {number} b @param {number} rate 1/s @param {number} dt */
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);

/** Linear approach limited to `maxDelta`. @param {number} a @param {number} b @param {number} maxDelta */
export function approach(a, b, maxDelta) {
  return a < b ? Math.min(a + maxDelta, b) : Math.max(a - maxDelta, b);
}

/** Wraps an angle to [-PI, PI). @param {number} a */
export const wrapAngle = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);

/** Interpolates along the shortest arc. @param {number} a @param {number} b @param {number} t */
export const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;

/**
 * Quaternion (x,y,z,w) from a unit axis and an angle.
 * @param {NumArray} out
 * @param {number} ax @param {number} ay @param {number} az @param {number} angle
 */
export function quatFromAxisAngle(out, ax, ay, az, angle) {
  const s = Math.sin(angle * 0.5);
  out[0] = ax * s;
  out[1] = ay * s;
  out[2] = az * s;
  out[3] = Math.cos(angle * 0.5);
  return out;
}

/**
 * Shortest-path spherical interpolation; `out` may alias `a` or `b`.
 * @param {NumArray} out @param {NumArray} a @param {NumArray} b @param {number} t
 */
export function quatSlerp(out, a, b, t) {
  let cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = cos < 0 ? -1 : 1;
  cos *= sign;
  let wa = 1 - t;
  let wb = t;
  if (cos < 0.9995) {
    const theta = Math.acos(cos);
    const inv = 1 / Math.sin(theta);
    wa = Math.sin(wa * theta) * inv;
    wb = Math.sin(wb * theta) * inv;
  }
  wb *= sign;
  const x = a[0] * wa + b[0] * wb;
  const y = a[1] * wa + b[1] * wb;
  const z = a[2] * wa + b[2] * wb;
  const w = a[3] * wa + b[3] * wb;
  const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  out[0] = x * n;
  out[1] = y * n;
  out[2] = z * n;
  out[3] = w * n;
  return out;
}

// @ts-check
// Cross-sections for lofts: superellipses, stations along an axis, airfoils.

/** @typedef {{z:number, x:number, w:number, bottom:number, top:number, nTop:number, nBottom:number}} Station */

/** @param {number} v @param {number} n */
const power = (v, n) => Math.sign(v) * Math.abs(v) ** (2 / n);

/**
 * Superellipse ring in the XY plane, counter-clockwise from +X. Exponent 2 = ellipse, 4+ = box.
 * @param {Station} s @param {number} points
 */
export function sectionRing(s, points) {
  const cy = (s.top + s.bottom) / 2;
  const h = (s.top - s.bottom) / 2;
  /** @type {number[]} */
  const ring = [];
  for (let j = 0; j < points; j++) {
    const a = ((j + 0.5) / points) * Math.PI * 2;
    const n = Math.sin(a) >= 0 ? s.nTop : s.nBottom;
    ring.push(s.x + s.w * power(Math.cos(a), n), cy + h * power(Math.sin(a), n), s.z);
  }
  return ring;
}

/**
 * Smooth interpolation (non-uniform Catmull-Rom) of rows sorted by their first column.
 * @param {number[][]} rows @param {number} t value of the first column
 */
export function interpolateRows(rows, t) {
  let i = 0;
  while (i < rows.length - 2 && t > rows[i + 1][0]) i++;
  const [a, b] = [rows[i], rows[i + 1]];
  const h = b[0] - a[0];
  const u = Math.min(1, Math.max(0, (t - a[0]) / h));
  /** @param {number} k @param {number} c */
  const tangent = (k, c) => {
    const p = rows[Math.max(0, k - 1)];
    const q = rows[Math.min(rows.length - 1, k + 1)];
    return (q[c] - p[c]) / (q[0] - p[0]);
  };
  return a.map((v, c) => {
    if (c === 0) return t;
    const [m0, m1] = [tangent(i, c) * h, tangent(i + 1, c) * h];
    const [u2, u3] = [u * u, u * u * u];
    return (
      v * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + b[c] * (3 * u2 - 2 * u3) + m1 * (u3 - u2)
    );
  });
}

/** Row [z, x, halfWidth, bottom, top, nTop, nBottom] at z. @param {number[][]} rows @param {number} z @returns {Station} */
export function stationAt(rows, z) {
  const [, x, w, bottom, top, nTop, nBottom] = interpolateRows(rows, z);
  return { z, x, w, bottom, top, nTop, nBottom };
}

/** Evenly spaced values including both ends. @param {number} from @param {number} to @param {number} steps */
export const range = (from, to, steps) =>
  Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);

/**
 * Downforce wing section (camber points down) at span position x.
 * @param {{x:number, y:number, z:number, chord:number, angle:number, thickness?:number}} o
 *   z = leading edge, angle = radians, trailing edge up @param {number} half points per surface
 */
export function airfoilRing({ x, y, z, chord, angle, thickness = 0.13 }, half) {
  /** @type {number[]} */
  const ring = [];
  const push = (/** @type {number} */ c, /** @type {number} */ side) => {
    const t =
      5 *
      thickness *
      (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1015 * c ** 4);
    const camber = -0.32 * c * (1 - c);
    const [u, v] = [c * chord, (camber + side * (t + 0.004)) * chord];
    ring.push(
      x,
      y + u * Math.sin(angle) + v * Math.cos(angle),
      z + u * Math.cos(angle) - v * Math.sin(angle)
    );
  };
  for (let i = 0; i <= half; i++) push(0.5 * (1 - Math.cos((i / half) * Math.PI)), 1);
  for (let i = half; i >= 0; i--) push(0.5 * (1 - Math.cos((i / half) * Math.PI)), -1);
  return ring;
}

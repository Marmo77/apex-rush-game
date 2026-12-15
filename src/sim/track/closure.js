// @ts-check
// Closes the lap: heading via the free arc, position via adjustable straights, height via dy.
import { clamp } from '../../core/math.js';

const DEG = Math.PI / 180;
const MAX_ITERATIONS = 40;
const MIN_STRETCH = 0.6;
const MAX_STRETCH = 1.6;

/**
 * Resolved segment. Plan coordinates: px east, py north, heading CCW from east.
 * @typedef {{id:string, straight:boolean, length:number, radius:number, turn:number, dy:number,
 *   bank:number, kerbs:string, runoff:{inner?:string, outer?:string}, nominal:number,
 *   adjustable:boolean, s0:number, px:number, py:number, heading:number, y0:number}} Segment
 */

/** @param {any} raw @param {string[]} adjustable @returns {Segment} */
function parseSegment(raw, adjustable) {
  const straight = raw.type === 'straight';
  /** @param {string} key */
  const need = (key) => {
    if (!Number.isFinite(raw[key])) throw new Error(`Track segment '${raw.id}': missing ${key}`);
    return raw[key];
  };
  if (!raw.id) throw new Error('Track segment without id');
  if (!straight && raw.type !== 'arc') throw new Error(`Track segment '${raw.id}': bad type`);
  const radius = straight ? 0 : need('radius');
  const turn = straight ? 0 : need('angleDeg') * DEG;
  return {
    id: raw.id,
    straight,
    length: straight ? need('length') : Math.abs(turn) * radius,
    radius,
    turn,
    dy: need('dy'),
    bank: (raw.bank ?? 0) * DEG,
    kerbs: raw.kerbs ?? 'none',
    runoff: raw.runoff ?? {},
    nominal: raw.length ?? 0,
    adjustable: adjustable.includes(raw.id),
    s0: 0,
    px: 0,
    py: 0,
    heading: 0,
    y0: 0,
  };
}

/** Position/heading at distance `d` into a segment. @param {Segment} g @param {number} d */
export function pointOnSegment(g, d) {
  const { px, py, heading: h } = g;
  if (g.straight) return { px: px + Math.cos(h) * d, py: py + Math.sin(h) * d, heading: h };
  const sign = Math.sign(g.turn);
  const end = h + (sign * d) / g.radius;
  const r = g.radius * sign;
  return {
    px: px + r * (Math.sin(end) - Math.sin(h)),
    py: py - r * (Math.cos(end) - Math.cos(h)),
    heading: end,
  };
}

/** Lays segments end to end; returns the end pose. @param {Segment[]} segments @param {number} heading */
function layOut(segments, heading) {
  let pose = { px: 0, py: 0, heading };
  let s = 0;
  for (const g of segments) {
    Object.assign(g, pose, { s0: s });
    pose = pointOnSegment(g, g.length);
    s += g.length;
  }
  return { ...pose, length: s };
}

/**
 * Min-norm Gauss-Newton over straight lengths. The end point moves along a straight's heading
 * when its length changes, so the Jacobian is exact.
 * @param {Segment[]} segments @param {number} heading @param {number} tolerance
 */
function closePosition(segments, heading, tolerance) {
  const adjustable = segments.filter((g) => g.adjustable);
  let end = layOut(segments, heading);
  for (let i = 0; i < MAX_ITERATIONS && Math.hypot(end.px, end.py) >= tolerance / 100; i++) {
    let [a, b, c] = [0, 0, 0]; // J * J^T = [[a, b], [b, c]]
    for (const g of adjustable) {
      const [cos, sin] = [Math.cos(g.heading), Math.sin(g.heading)];
      a += cos * cos;
      b += cos * sin;
      c += sin * sin;
    }
    const det = a * c - b * b;
    if (Math.abs(det) < 1e-9) throw new Error('Track closure: adjustable straights are parallel');
    const u = (c * end.px - b * end.py) / det;
    const v = (a * end.py - b * end.px) / det;
    for (const g of adjustable) {
      const length = g.length - (Math.cos(g.heading) * u + Math.sin(g.heading) * v);
      g.length = clamp(length, g.nominal * MIN_STRETCH, g.nominal * MAX_STRETCH);
    }
    end = layOut(segments, heading);
  }
  return end;
}

/** Spreads the dy residual over adjustable straights. @param {Segment[]} segments */
function closeHeight(segments) {
  const residual = segments.reduce((sum, g) => sum + g.dy, 0);
  const total = segments.reduce((sum, g) => sum + (g.adjustable ? g.length : 0), 0);
  let y = 0;
  for (const g of segments) {
    if (g.adjustable) g.dy -= (residual * g.length) / total;
    g.y0 = y;
    y += g.dy;
  }
}

/** @param {any} spec parsed track spec */
export function solveSegments(spec) {
  const { closure } = spec;
  /** @type {Segment[]} */
  const segments = spec.segments.map((/** @type {any} */ raw) =>
    parseSegment(raw, closure.adjustableStraights)
  );
  for (const id of closure.adjustableStraights) {
    if (!segments.some((g) => g.id === id && g.straight))
      throw new Error(`Track closure: '${id}' is not a straight`);
  }
  const free = segments.find((g) => g.id === closure.freeArc);
  if (!free || free.straight) throw new Error(`Track closure: no free arc '${closure.freeArc}'`);
  const others = segments.reduce((sum, g) => sum + (g === free ? 0 : g.turn), 0);
  free.turn = -2 * Math.PI - others;
  free.length = Math.abs(free.turn) * free.radius;

  const end = closePosition(segments, spec.startHeadingDeg * DEG, closure.maxResidualM);
  const residual = Math.hypot(end.px, end.py);
  if (residual > closure.maxSmoothingShiftM)
    throw new Error(`Track closure: residual ${residual.toFixed(2)} m`);
  closeHeight(segments);
  return { segments, length: end.length, endX: end.px, endY: end.py, residual };
}

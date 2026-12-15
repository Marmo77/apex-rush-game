// @ts-check
// Centreline samples: closed, evenly spaced structure-of-arrays.
import { Surface } from '../../core/enums.js';
import { smoothstep } from '../../core/math.js';
import { pointOnSegment } from './closure.js';

/** @typedef {import('./closure.js').Segment} Segment */
/** @typedef {{segments: Segment[], length:number, endX:number, endY:number}} Solved */
/** @typedef {ReturnType<typeof buildSamples>} Samples */

const TRANSITION_M = 24; // bank and wall blend length between segments

/** Circular box blur applied twice (smooth transitions). @param {Float64Array} data @param {number} radius */
export function blurLoop(data, radius) {
  const n = data.length;
  for (let pass = 0; pass < 2; pass++) {
    const src = data.slice();
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += src[(i + k + n) % n];
      data[i] = sum / (2 * radius + 1);
    }
  }
}

/** @type {Record<string, number>} */
const RUNOFF = {
  grass: Surface.GRASS,
  gravel: Surface.GRAVEL,
  mud: Surface.MUD,
  sand: Surface.SAND,
};

/**
 * One or two bands outwards from the road.
 * @param {string | undefined} text e.g. "gravel8" or "mud4+grass10" @param {number} grass default width
 * @returns {{surface:number, width:number}[]}
 */
function parseRunoff(text, grass) {
  if (!text) return [{ surface: Surface.GRASS, width: grass }];
  return text.split('+').map((part) => {
    const match = /^(grass|gravel|mud|sand)(\d+(?:\.\d+)?)$/.exec(part);
    if (!match) throw new Error(`Track runoff '${text}' is not <surface><metres>[+...]`);
    return { surface: RUNOFF[match[1]], width: Number(match[2]) };
  });
}

/** Cross profile of one side of a segment. @param {Segment} g @param {number} side +1 left @param {any} spec */
function sideProfile(g, side, spec) {
  const role = Math.sign(g.turn) === side ? 'inner' : 'outer';
  const kerb = !g.straight && (g.kerbs === 'both' || g.kerbs === role);
  const defaults = spec.runoffDefaults;
  const [inner, outer = inner] = parseRunoff(g.runoff[role] ?? defaults.runoff, defaults.grass);
  const kerbEdge = spec.width / 2 + (kerb ? spec.runoffDefaults.kerb : 0);
  const edge = kerbEdge + inner.width;
  const wall = outer === inner ? edge : edge + outer.width;
  return { kerbEdge, surface: inner.surface, edge, outer: outer.surface, wall };
}

/**
 * `slope` is dy/dlateral (lateral + = left), `grade` is dy/ds. Pairs are [left, right].
 * @param {Solved} solved @param {any} spec
 */
export function buildSamples(solved, spec) {
  const n = Math.round(solved.length / spec.sampleStep);
  const step = solved.length / n;
  const array = () => new Float64Array(n);
  const out = {
    count: n,
    step,
    halfWidth: spec.width / 2,
    road: /** @type {number} */ (spec.road === 'dirt' ? Surface.DIRT : Surface.ASPHALT),
    x: array(),
    y: array(),
    z: array(),
    tx: array(),
    tz: array(),
    grade: array(),
    slope: array(),
    curvature: array(),
    kerbEdge: [array(), array()],
    wall: [array(), array()],
    /** Where the inner runoff band ends and the outer one starts. */
    runoffEdge: [array(), array()],
    runoff: [new Uint8Array(n), new Uint8Array(n)],
    outer: [new Uint8Array(n), new Uint8Array(n)],
  };
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = i * step;
    while (k + 1 < solved.segments.length && s >= solved.segments[k + 1].s0) k++;
    const g = solved.segments[k];
    const d = s - g.s0;
    const u = d / g.length;
    const p = pointOnSegment(g, d);
    // Plan (east, north) -> world (x, -z). The residual (< 1 cm) is spread along the loop.
    out.x[i] = p.px - (solved.endX * s) / solved.length;
    out.z[i] = (solved.endY * s) / solved.length - p.py;
    out.tx[i] = Math.cos(p.heading);
    out.tz[i] = -Math.sin(p.heading);
    out.y[i] = g.y0 + g.dy * smoothstep(0, 1, u);
    out.grade[i] = (g.dy * 6 * u * (1 - u)) / g.length;
    out.curvature[i] = g.straight ? 0 : Math.sign(g.turn) / g.radius;
    out.slope[i] = -Math.sign(g.turn) * Math.tan(g.bank); // outside of the corner is higher
    for (let j = 0; j < 2; j++) {
      const side = sideProfile(g, j === 0 ? 1 : -1, spec);
      out.kerbEdge[j][i] = side.kerbEdge;
      out.wall[j][i] = side.wall;
      out.runoff[j][i] = side.surface;
      out.runoffEdge[j][i] = side.edge;
      out.outer[j][i] = side.outer;
    }
  }
  const radius = Math.round(TRANSITION_M / step / 4);
  for (const data of [out.slope, ...out.wall, ...out.runoffEdge]) blurLoop(data, radius);
  return out;
}

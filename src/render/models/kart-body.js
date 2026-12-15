// @ts-check
// Kart bodywork: tub with a real cockpit opening, sidepods, engine cover, floor, start numbers.
// Model space: metres, ground at y = 0, forward = -Z, right = +X.
import { ExtrudeGeometry, Matrix4, Shape } from 'three';
import { clamp01, smoothstep } from '../../core/math.js';
import { finish, FINISH, Glow, Slot } from './palette.js';
import { range, sectionRing, stationAt } from './sections.js';

/** @typedef {import('./mesh-builder.js').MeshBuilder} MeshBuilder */
/** Resolution helper: scaled segment count with a floor. @typedef {(n:number, min?:number) => number} Detail */

/** [z, x, halfWidth, bottom, top, exponent top, exponent bottom] */
const TUB = [
  [-1.74, 0, 0.06, 0.235, 0.285, 2, 2],
  [-1.71, 0, 0.1, 0.21, 0.31, 2.2, 2.2],
  [-1.55, 0, 0.145, 0.188, 0.358, 2.5, 2.8],
  [-1.3, 0, 0.178, 0.168, 0.428, 2.7, 3.2],
  [-1, 0, 0.212, 0.146, 0.508, 2.8, 3.6],
  [-0.7, 0, 0.258, 0.125, 0.578, 3, 4],
  [-0.4, 0, 0.306, 0.11, 0.632, 3.2, 4],
  [-0.1, 0, 0.334, 0.104, 0.658, 3.4, 4],
  [0.25, 0, 0.336, 0.1, 0.672, 3.4, 4],
  [0.6, 0, 0.318, 0.1, 0.69, 3.2, 4],
  [0.85, 0, 0.262, 0.112, 0.655, 2.8, 3.6],
  [1.15, 0, 0.18, 0.14, 0.545, 2.5, 3],
  [1.44, 0, 0.1, 0.2, 0.42, 2.2, 2.4],
];
const COCKPIT = { z: 0.19, halfLength: 0.43, halfWidth: 0.212, floor: 0.3, wall: 0.035 };

const SIDEPOD = [
  [-0.3, 0.5, 0.14, 0.245, 0.5, 3.2, 3.6],
  [-0.1, 0.512, 0.165, 0.225, 0.518, 3.2, 3.8],
  [0.25, 0.5, 0.17, 0.212, 0.508, 3, 3.8],
  [0.6, 0.428, 0.142, 0.2, 0.452, 2.8, 3.4],
  [0.95, 0.318, 0.092, 0.195, 0.365, 2.4, 2.8],
  [1.22, 0.225, 0.04, 0.215, 0.285, 2, 2],
];
const COVER = [
  [0.6, 0, 0.125, 0.5, 1.02, 2.3, 4],
  [0.78, 0, 0.152, 0.48, 1.015, 2.2, 4],
  [1, 0, 0.14, 0.4, 0.9, 2, 3],
  [1.25, 0, 0.1, 0.34, 0.7, 2, 2.5],
  [1.47, 0, 0.052, 0.34, 0.5, 2, 2],
];

/** Half width of the cockpit opening at z. @param {number} z */
export function cockpitHalfWidth(z) {
  const u = Math.abs((z - COCKPIT.z) / COCKPIT.halfLength);
  return u < 1 ? COCKPIT.halfWidth * (1 - u ** 3) ** (1 / 2.4) : 0;
}

/** Height of the tub's upper surface. @param {number} x @param {number} z */
export function tubTop(x, z) {
  const s = stationAt(TUB, z);
  const u = Math.min(1, Math.abs(x) / s.w);
  return (s.top + s.bottom) / 2 + ((s.top - s.bottom) / 2) * (1 - u ** s.nTop) ** (1 / s.nTop);
}

/** Whether a point lies inside the tub. @param {number[]} p */
export function insideTub([x, y, z]) {
  const s = stationAt(TUB, z);
  const v = (y - (s.top + s.bottom) / 2) / ((s.top - s.bottom) / 2);
  const n = v > 0 ? s.nTop : s.nBottom;
  return Math.abs(x / s.w) ** n + Math.abs(v) ** n < 1;
}

/** Opening and livery lines get extra rings so that edges stay crisp. @param {Detail} d */
function tubStations(d) {
  const { z, halfLength } = COCKPIT;
  const [front, back] = [z - halfLength, z + halfLength];
  return [
    ...range(-1.74, -1.64, d(3, 1)),
    ...range(-1.6, front - 0.03, d(16, 4)),
    ...range(front, front + 0.1, d(5, 1)),
    ...range(front + 0.14, back - 0.14, d(12, 2)),
    ...range(back - 0.1, back, d(5, 1)),
    ...range(back + 0.04, 1.44, d(12, 3)),
  ];
}

/** @param {number} _ring @param {number} _j @param {{x:number,y:number,z:number}} p */
function paintTub(_ring, _j, p) {
  const open = cockpitHalfWidth(p.z);
  if (open > 0 && Math.abs(p.x) < open - 0.012 && p.y < tubTop(p.x, p.z) - 0.02 && p.y > 0.25) {
    return FINISH.carbonMatt;
  }
  return FINISH.tub;
}

/**
 * Sinks the points inside the opening to the cockpit floor. The nearest point on each side is
 * first moved onto the opening, so the edge follows the rim instead of the mesh columns.
 * @param {number[]} ring @param {number} z @param {number} open half width
 */
function cutCockpit(ring, z, open) {
  for (const side of [1, -1]) {
    let nearest = -1;
    let error = Infinity;
    for (let j = 0; j < ring.length / 3; j++) {
      const e = Math.abs(ring[3 * j] * side - open);
      if (ring[3 * j + 1] > 0.4 && e < error) [nearest, error] = [j, e];
    }
    ring[3 * nearest] = side * open;
    ring[3 * nearest + 1] = tubTop(open, z);
  }
  const ramp = smoothstep(0, 0.1, open); // front and rear lips
  for (let j = 0; j < ring.length / 3; j++) {
    const y = ring[3 * j + 1];
    if (y < 0.4) continue;
    const depth = clamp01((open - Math.abs(ring[3 * j])) / COCKPIT.wall) * ramp;
    ring[3 * j + 1] = y + (COCKPIT.floor - y) * depth;
  }
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addTub(b, d) {
  const points = d(52, 14);
  const rings = tubStations(d).map((z) => {
    const ring = sectionRing(stationAt(TUB, z), points);
    const open = cockpitHalfWidth(z);
    if (open > 0) cutCockpit(ring, z, open);
    return ring;
  });
  b.loft(rings, paintTub);
  const count = d(40, 12);
  const rim = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const z = COCKPIT.z - Math.cos(a) * COCKPIT.halfLength * 0.985;
    const x = Math.sign(Math.sin(a)) * cockpitHalfWidth(z);
    return [x, tubTop(x, z) + 0.006, z];
  });
  b.tube(rim, 0.023, d(72, 16), d(8, 4), FINISH.carbonMatt, true);
}

/** Intake: recessed dark duct, rounded lip, then the outer skin. @param {number[][]} rows @param {number} front @param {number} points */
function ductRings(rows, front, points) {
  const lip = stationAt(rows, front);
  const inset = (/** @type {number} */ k, /** @type {number} */ z) => {
    const [cy, h] = [(lip.top + lip.bottom) / 2, (lip.top - lip.bottom) / 2];
    return sectionRing({ ...lip, w: lip.w * k, top: cy + h * k, bottom: cy - h * k, z }, points);
  };
  return [
    inset(0.7, front + 0.17),
    inset(0.8, front + 0.02),
    inset(0.88, front - 0.012),
    inset(0.96, front - 0.014),
  ];
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addSidepods(b, d) {
  const points = d(36, 10);
  b.mirrored(() => {
    const skin = range(-0.3, 1.22, d(24, 5)).map((z) => sectionRing(stationAt(SIDEPOD, z), points));
    b.loft([...ductRings(SIDEPOD, -0.3, points), ...skin], (ring) => {
      if (ring < 1) return FINISH.cavity;
      return ring < 4 ? FINISH.carbon : FINISH.pod;
    });
    if (d(10, 1) < 5) return;
    for (let i = 0; i < 5; i++) {
      const z = 0.2 + i * 0.075; // cooling louvres
      const y = stationAt(SIDEPOD, z).top;
      b.plate(
        [
          [z, y - 0.01],
          [z + 0.05, y - 0.012],
          [z + 0.045, y + 0.012],
        ],
        0.47,
        0.15,
        FINISH.carbon,
        0.002
      );
    }
  });
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addEngineCover(b, d) {
  const points = d(32, 10);
  const skin = range(0.6, 1.47, d(20, 5)).map((z) => sectionRing(stationAt(COVER, z), points));
  b.loft(skin, (_ring, _j, p) => (p.z < 0.615 ? FINISH.carbonMatt : FINISH.cover));
  const intake = [
    [0.55, 0, 0.098, 0.885, 1.035, 2.4, 2.8],
    [0.7, 0, 0.112, 0.86, 1.04, 2.3, 2.6],
    [0.86, 0, 0.088, 0.87, 1.025, 2.2, 2.4],
    [0.98, 0, 0.03, 0.84, 0.9, 2, 2],
  ];
  const throat = range(0.55, 0.98, d(16, 4)).map((z) => sectionRing(stationAt(intake, z), points));
  b.loft([...ductRings(intake, 0.55, points), ...throat], (ring) => {
    if (ring < 1) return FINISH.cavity;
    return ring < 4 ? FINISH.carbon : FINISH.accent;
  });
  b.plate(
    [
      [0.82, 0.99],
      [1.2, 0.99],
      [1.34, 0.96],
      [1.36, 0.72],
      [1.28, 0.62],
      [1, 0.86],
    ],
    0,
    0.014,
    FINISH.secondary
  );
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addFloor(b, d) {
  const half = [
    [0.1, -0.98], [0.26, -0.86], [0.4, -0.56], [0.7, -0.4], [0.75, -0.3], [0.75, 0.5],
    [0.7, 0.62], [0.56, 0.7], [0.54, 1.3], [0.5, 1.36],
  ]; // prettier-ignore
  const shape = new Shape();
  const outline = [...half, ...half.map(([x, z]) => [-x, z]).reverse()];
  outline.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelSize: 0.005,
    bevelThickness: 0.005,
    bevelSegments: 1,
  });
  // Shape (x, z) lies in the XY plane: rotate it to the ground.
  b.add(geometry, FINISH.carbon, new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.08, 0));
  addAero(b, d);
}

/** Floor edges, turning vanes and diffuser. @param {MeshBuilder} b @param {Detail} d */
function addAero(b, d) {
  b.mirrored(() => {
    const edge = [
      [-0.36, 0.08],
      [-0.3, 0.105],
      [0.45, 0.105],
      [0.56, 0.08],
    ];
    b.plate(edge, 0.745, 0.012, FINISH.accent);
    if (d(10, 1) < 5) return;
    for (const [x, rise] of [
      [0.36, 0.17],
      [0.58, 0.12],
    ]) {
      // Turning vanes ahead of the sidepods.
      b.plate(
        [
          [-0.66, 0.075],
          [-0.4, 0.075],
          [-0.36, 0.1 + rise],
          [-0.5, 0.08 + rise],
        ],
        x,
        0.01,
        FINISH.carbon
      );
    }
    for (const x of [0.12, 0.27, 0.42]) {
      b.plate(
        [
          [1.1, 0.06],
          [1.5, 0.12],
          [1.5, 0.24],
          [1.3, 0.1],
        ],
        x,
        0.01,
        FINISH.carbon
      ); // diffuser
    }
  });
  b.plate(
    [
      [1.2, 0.09],
      [1.5, 0.235],
      [1.5, 0.25],
      [1.2, 0.105],
    ],
    0,
    0.94,
    FINISH.carbonMatt
  );
}

/** Seven-segment layout: [u0, v0, u1, v1] in a 1 x 2 cell, order = bit order of digitMask(). */
const SEGMENTS = [
  [0.12, 1.82, 0.88, 2], [0.82, 1.01, 1, 1.94], [0.82, 0.06, 1, 0.99], [0.12, 0, 0.88, 0.18],
  [0, 0.06, 0.18, 0.99], [0, 1.01, 0.18, 1.94], [0.12, 0.91, 0.88, 1.09],
]; // prettier-ignore

/**
 * Start number draped over the bodywork: `project(u, v)` returns a surface point.
 * All seven segments are modelled; the shader hides the unlit ones per kart.
 * @param {MeshBuilder} b @param {(u:number, v:number) => number[]} project
 */
function addDigit(b, project) {
  SEGMENTS.forEach(([u0, v0, u1, v1], k) => {
    const ink = finish(0xffffff, 0.35, 0, Glow.NONE, Slot.DIGIT + k);
    const steps = range(v0, v1, v1 - v0 > 0.5 ? 4 : 1);
    const rings = steps.map((v) =>
      range(u0, u1, u1 - u0 > 0.5 ? 4 : 1).flatMap((u) => project(u, v))
    );
    b.loft(rings, ink, { closed: false, caps: false, flip: true });
  });
}

/** @param {MeshBuilder} b */
export function addNumbers(b) {
  const lift = 0.004;
  addDigit(b, (u, v) => {
    const [x, z] = [(0.5 - u) * 0.15, -0.88 + v * 0.13];
    return [x, tubTop(x, z) + lift, z];
  });
  for (const side of [1, -1]) {
    addDigit(b, (u, v) => {
      const y = 0.29 + v * 0.085;
      const z = 0.06 + side * (0.5 - u) * 0.14;
      const s = stationAt(SIDEPOD, z);
      const [cy, h] = [(s.top + s.bottom) / 2, (s.top - s.bottom) / 2];
      const n = y > cy ? s.nTop : s.nBottom;
      const bulge = (1 - Math.abs((y - cy) / h) ** n) ** (1 / n);
      return [side * (s.x + s.w * bulge + lift), y, z];
    });
  }
}

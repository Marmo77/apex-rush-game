// @ts-check
// Assembles the animated kart parts at three levels of detail.
import { SphereGeometry } from 'three';
import { addEngineCover, addFloor, addNumbers, addSidepods, addTub } from './kart-body.js';
import {
  addDriver,
  addExhausts,
  addFrontWing,
  addHalo,
  addMirrors,
  addRearWing,
  addSuspension,
  box,
  place,
} from './kart-details.js';
import { MeshBuilder } from './mesh-builder.js';
import { FINISH } from './palette.js';
import { range, sectionRing } from './sections.js';

/** @typedef {import('./kart-body.js').Detail} Detail */

/** Pivots in model space (ground at y = 0). Wheel order: FL, FR, RL, RR. */
export const WHEEL_RADIUS = 0.31;
export const WHEELS = [
  [-0.86, WHEEL_RADIUS, -1.15],
  [0.86, WHEEL_RADIUS, -1.15],
  [-0.8, WHEEL_RADIUS, 1.05],
  [0.8, WHEEL_RADIUS, 1.05],
];
export const HEAD_PIVOT = [0, 0.75, 0.27];
export const STEERING_PIVOT = [0, 0.615, -0.135];

/** Resolution multiplier per level of detail. */
const LEVELS = [0.85, 0.42, 0.14];
export const LOD_COUNT = LEVELS.length;

/** @param {number} lod @returns {Detail} */
const detailFor =
  (lod) =>
  (n, min = 1) =>
    Math.max(min, Math.round(n * LEVELS[lod]));

/** @param {Detail} d @param {number} lod */
function buildBody(d, lod) {
  const b = new MeshBuilder();
  addTub(b, d);
  addSidepods(b, d);
  addEngineCover(b, d);
  addFloor(b, d);
  addFrontWing(b, d);
  addRearWing(b, d);
  addDriver(b, d);
  addHalo(b, d);
  if (lod < 2) {
    addNumbers(b);
    addSuspension(b, d);
    addExhausts(b, d);
    addMirrors(b, d);
  }
  return b.build();
}

/** Outer face towards +X. @param {Detail} d @param {number} width @param {number} lod */
function buildWheel(d, width, lod) {
  const b = new MeshBuilder();
  const w = width / 2;
  const R = WHEEL_RADIUS;
  const groove = lod === 0 ? 0.006 : 0;
  const full = [
    [w * 0.12, R], [w * 0.16, R - groove], [w * 0.22, R - groove], [w * 0.26, R], [w * 0.62, R - 0.001],
    [w * 0.84, R - 0.009], [w * 0.96, R - 0.03], [w, R - 0.055], [w * 1.0, R - 0.075], [w * 0.97, R - 0.1],
    [w * 0.9, 0.197],
  ]; // prettier-ignore
  const half = lod === 2 ? [full[0], full[4], full[6], full[9], full[10]] : full;
  const skin = [...half.map(([x, r]) => [-x, r]).reverse(), ...half];
  const outerBand = lod === 2 ? -1 : skin.length - 4; // coloured sidewall ring
  b.revolve(skin, d(76, 14), (_i, j) => {
    if (j === outerBand) return FINISH.accent;
    return j > 6 && j < skin.length - 7 ? FINISH.tread : FINISH.rubber;
  });
  const barrel = [
    [-w * 0.9, 0.2], [w * 0.88, 0.2], [w * 0.93, 0.196], [w * 0.93, 0.186], [w * 0.8, 0.178], [-w * 0.85, 0.178],
  ]; // prettier-ignore
  b.revolve(barrel, d(48, 12), (_i, j) => (j > 0 && j < 5 ? FINISH.metal : FINISH.darkMetal));
  if (lod < 2)
    b.revolve(
      [
        [-0.02, 0.05],
        [-0.02, 0.152],
        [0.006, 0.152],
        [0.006, 0.05],
      ],
      d(36, 10),
      FINISH.disc
    );
  addSpokes(b, w, lod);
  const hub = [
    [-w * 0.5, 0.001],
    [-w * 0.5, 0.05],
    [w * 0.68, 0.05],
    [w * 0.72, 0.044],
    [w * 0.72, 0.001],
  ];
  b.revolve(hub, d(24, 8), FINISH.darkMetal);
  const nut = [
    [w * 0.7, 0.001],
    [w * 0.7, 0.026],
    [w * 0.92, 0.022],
    [w * 0.92, 0.001],
  ];
  if (lod < 2) b.revolve(nut, 6, FINISH.accent);
  return b.build();
}

/** Ten tapered, dished spokes. @param {MeshBuilder} b @param {number} w half width @param {number} lod */
function addSpokes(b, w, lod) {
  const count = lod === 2 ? 5 : 10;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const rings = [0.04, 0.09, 0.15, 0.175, 0.19].map((r) => {
      const x = w * (0.64 + 0.27 * (r / 0.19) ** 2);
      const thick = 0.02;
      const side = r > 0.18 ? 0.024 : 0.016 - 0.035 * (r - 0.04); // flares into the rim
      const corners = [
        [x, side],
        [x - 0.006, side + 0.004],
        [x - thick, side],
        [x - thick, -side],
        [x - 0.006, -side - 0.004],
        [x, -side],
      ];
      return corners.flatMap(([px, t]) => [px, r * cos - t * sin, r * sin + t * cos]);
    });
    b.loft(rings, FINISH.metal);
  }
}

/** Front segment of a unit sphere. @param {Detail} d */
const visorGeometry = (d) =>
  new SphereGeometry(
    1,
    d(28, 8),
    d(8, 3),
    Math.PI * 1.11,
    Math.PI * 0.78,
    Math.PI * 0.37,
    Math.PI * 0.21
  );

/** Helmet around the neck pivot. @param {Detail} d @param {number} lod */
function buildHead(d, lod) {
  const b = new MeshBuilder();
  const [cy, rx, ry, rz] = [0.125, 0.126, 0.142, 0.158];
  const rings = range(-0.985, 0.985, d(24, 6)).map((u) => {
    const r = Math.sqrt(1 - u * u);
    const jaw = u < 0 ? 0.92 : 1;
    const station = {
      z: u * rz,
      x: 0,
      w: rx * r,
      bottom: cy - ry * r * jaw,
      top: cy + ry * r,
      nTop: 2.1,
      nBottom: 2.5,
    };
    return sectionRing(station, d(36, 10));
  });
  b.loft(rings, FINISH.helmet);
  b.add(
    visorGeometry(d),
    FINISH.visor,
    place([0, cy, -0.002], [0, 0, 0], [rx * 1.035, ry * 1.03, rz * 1.03])
  );
  if (lod === 0) {
    const spoiler = new SphereGeometry(1, 20, 10);
    b.add(spoiler, FINISH.carbon, place([0, cy + 0.105, 0.1], [0.5, 0, 0], [0.062, 0.018, 0.075]));
    b.mirrored(() =>
      b.tube(
        [
          [0.118, cy + 0.012, -0.05],
          [0.131, cy + 0.012, -0.03],
        ],
        0.013,
        1,
        8,
        FINISH.darkMetal
      )
    );
  }
  b.tube(
    [
      [0, -0.05, 0.02],
      [0, 0.03, 0.01],
    ],
    0.055,
    1,
    d(12, 5),
    FINISH.glove
  );
  return b.build();
}

/** @param {Detail} d */
function buildSteering(d) {
  const b = new MeshBuilder();
  box(b, d, [0.15, 0.085, 0.022], 0.01, FINISH.carbon, place([0, 0, 0]));
  box(b, d, [0.07, 0.036, 0.004], 0.0015, FINISH.display, place([0, 0.014, 0.0125]));
  b.mirrored(() => {
    b.tube(
      [
        [0.078, 0.05, 0],
        [0.104, 0.035, 0.004],
        [0.106, -0.03, 0.004],
        [0.08, -0.055, 0],
      ],
      0.0125,
      d(10, 4),
      d(8, 4),
      FINISH.glove
    );
    b.tube(
      [
        [0.045, 0.022, 0.012],
        [0.045, 0.022, 0.018],
      ],
      0.006,
      1,
      8,
      FINISH.accent
    );
    b.tube(
      [
        [0.045, -0.018, 0.012],
        [0.045, -0.018, 0.018],
      ],
      0.006,
      1,
      8,
      FINISH.brakeLight
    );
  });
  return b.build();
}

/** Geometry per part and level of detail. The steering wheel exists only at level 0. */
export function buildKartGeometry() {
  return LEVELS.map((_, lod) => {
    const d = detailFor(lod);
    return {
      body: buildBody(d, lod),
      wheelFront: buildWheel(d, 0.28, lod),
      wheelRear: buildWheel(d, 0.4, lod),
      head: buildHead(d, lod),
      steering: lod === 0 ? buildSteering(d) : null,
    };
  });
}

/** Triangles of one complete kart. @param {ReturnType<typeof buildKartGeometry>[number]} parts */
export function countTriangles(parts) {
  const tris = (/** @type {any} */ g) => (g ? g.index.count / 3 : 0);
  return (
    tris(parts.body) +
    2 * tris(parts.wheelFront) +
    2 * tris(parts.wheelRear) +
    tris(parts.head) +
    tris(parts.steering)
  );
}

/** Bits of the lit segments, see SEGMENTS in kart-body.js. @param {number} digit 0-9 */
export const digitMask = (digit) =>
  [
    0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110, 0b1101101, 0b1111101, 0b0000111,
    0b1111111, 0b1101111,
  ][digit];

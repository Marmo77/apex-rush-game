// @ts-check
// Farm buildings and track furniture. Origin on the ground, front towards +Z.
import { BoxGeometry, CylinderGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { place } from './kart-details.js';
import { MeshBuilder } from './mesh-builder.js';
import { finish, Glow } from './palette.js';

/** @typedef {import('./palette.js').Finish} Finish */

const matt = (/** @type {number} */ color) => finish(color, 0.95, 0);
const C = {
  barn: matt(0xb5342a),
  trim: matt(0xf6efe0),
  roof: matt(0x5b4a45),
  roofBlue: matt(0x3f6f8f),
  plaster: matt(0xf3e6c8),
  stone: matt(0xa9a196),
  wood: matt(0x9a6a3c),
  darkWood: matt(0x6f4a2a),
  straw: matt(0xd9b763),
  strawDark: matt(0xb8924a),
  steel: matt(0xb9c4c9),
  dark: matt(0x2a2622),
  window: finish(0xffd98a, 0.4, 0, Glow.STEADY),
  red: matt(0xd8392f),
  volt: finish(0xd7ff2e, 0.5, 0, Glow.STEADY),
  pumpkin: matt(0xf07a1a),
  stem: matt(0x4f7a2c),
  milk: matt(0xf4f7fb),
};

/** @param {MeshBuilder} b @param {number[]} size @param {number[]} at @param {Finish} f @param {number[]} [turn] @param {number} [radius] */
function box(b, size, at, f, turn, radius = 0.04) {
  b.add(new RoundedBoxGeometry(size[0], size[1], size[2], 1, radius), f, place(at, turn));
}
/** @param {MeshBuilder} b @param {number[]} r top and bottom radius @param {number} h @param {number[]} at centre @param {Finish} f @param {number[]} [turn] @param {number} [sides] */
function cylinder(b, r, h, at, f, turn, sides = 18) {
  b.add(new CylinderGeometry(r[0], r[1], h, sides), f, place(at, turn));
}
/** Extruded outline in XY, `depth` along Z. @param {MeshBuilder} b @param {number[][]} outline @param {number} depth @param {Finish} f */
function prism(b, outline, depth, f) {
  const ring = (/** @type {number} */ z) => outline.flatMap(([x, y]) => [x, y, z]);
  b.loft([ring(-depth / 2), ring(depth / 2)], f);
}

/** Red gambrel barn with an X door, 13 x 18 m. */
export function buildBarn() {
  const b = new MeshBuilder();
  const gable = [
    [-6, -2],
    [6, -2],
    [6, 5],
    [4.2, 8],
    [0, 9.8],
    [-4.2, 8],
    [-6, 5],
  ];
  prism(b, gable, 17, C.barn);
  for (const side of [1, -1]) {
    const edges = [
      [6.5, 4.7, 4.2, 8.2],
      [4.3, 8.1, -0.1, 10],
    ];
    for (const [x0, y0, x1, y1] of edges) {
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const at = [(side * (x0 + x1)) / 2, (y0 + y1) / 2, 0];
      const tilt = side > 0 ? angle : Math.PI - angle;
      box(b, [Math.hypot(x1 - x0, y1 - y0) + 0.3, 0.3, 18.4], at, C.roof, [0, 0, tilt]);
    }
  }
  for (const z of [8.55, -8.55]) {
    box(b, [4.6, 4.6, 0.16], [0, 2.1, z], C.trim);
    box(b, [4, 4, 0.22], [0, 2, z], C.barn);
    for (const turn of [0.785, -0.785]) box(b, [5.3, 0.35, 0.28], [0, 2, z], C.trim, [0, 0, turn]);
    box(b, [1.9, 1.9, 0.2], [0, 6.6, z], C.trim);
    box(b, [1.5, 1.5, 0.26], [0, 6.6, z], C.window);
    for (const x of [-5.95, 5.95]) box(b, [0.4, 7, 0.4], [x, 1.5, z], C.trim);
  }
  for (const x of [6.02, -6.02]) {
    for (const z of [-5, 0, 5]) {
      box(b, [0.16, 1.7, 1.7], [x, 2.8, z], C.trim);
      box(b, [0.22, 1.3, 1.3], [x, 2.8, z], C.window);
    }
  }
  return b.build();
}

/** Steel silo, 14 m. */
export function buildSilo() {
  const b = new MeshBuilder();
  const profile = [
    [-2, 2.4],
    [0, 2.4],
  ];
  for (let y = 0.6; y <= 11; y += 1.3) profile.push([y, 2.4], [y + 0.1, 2.52], [y + 0.2, 2.4]);
  profile.push([11.6, 2.4], [12.6, 2], [13.3, 1.2], [13.6, 0.01]);
  const start = b.positions.length;
  b.revolve(profile, 24, (_i, j) => (j > profile.length - 6 ? C.red : C.steel), { closed: false });
  for (const data of [b.positions, b.normals]) {
    for (let i = start; i < data.length; i += 3) [data[i], data[i + 1]] = [-data[i + 1], data[i]];
  }
  return b.build();
}

/** Tower of the windmill; blades are separate. Hub at WINDMILL_HUB. */
export const WINDMILL_HUB = [0, 12.2, 3.1];
export function buildWindmill() {
  const b = new MeshBuilder();
  cylinder(b, [2.3, 3.9], 12, [0, 5, 0], C.plaster, undefined, 12);
  cylinder(b, [4, 4.3], 2, [0, 0, 0], C.stone, undefined, 12);
  cylinder(b, [0.2, 3], 3.4, [0, 12.7, 0], C.roofBlue, undefined, 12);
  cylinder(b, [0.3, 0.3], 2, [0, WINDMILL_HUB[1], 2.2], C.darkWood, [Math.PI / 2, 0, 0], 10);
  box(b, [1.7, 2.8, 0.5], [0, 1.6, 3.65], C.darkWood, [-0.13, 0, 0]);
  for (const [y, z] of [
    [5.6, 3.15],
    [8.8, 2.75],
  ]) {
    box(b, [1.3, 1.5, 0.4], [0, y, z], C.trim, [-0.13, 0, 0]);
    box(b, [0.95, 1.15, 0.46], [0, y, z], C.window, [-0.13, 0, 0]);
  }
  return b.build();
}

/** Four lattice sails around the Z axis. */
export function buildBlades() {
  const b = new MeshBuilder();
  for (let k = 0; k < 4; k++) {
    const turn = new Matrix4().makeRotationZ((k * Math.PI) / 2);
    const part = (
      /** @type {number[]} */ size,
      /** @type {number[]} */ at,
      /** @type {Finish} */ f
    ) =>
      b.add(
        new RoundedBoxGeometry(size[0], size[1], size[2], 1, 0.03),
        f,
        turn.clone().multiply(place(at))
      );
    part([0.25, 8.4, 0.2], [0, 4.4, 0], C.darkWood);
    part([1.5, 6.4, 0.07], [0.85, 5.2, 0.02], C.trim);
    for (let i = 0; i < 6; i++) part([1.6, 0.1, 0.14], [0.85, 2.2 + i * 1.2, 0.04], C.wood);
  }
  cylinder(b, [0.5, 0.5], 0.5, [0, 0, 0.1], C.red, [Math.PI / 2, 0, 0], 12);
  return b.build();
}

/** Striped lighthouse, 19 m. */
export function buildLighthouse() {
  const b = new MeshBuilder();
  const r = (/** @type {number} */ y) => 2.9 - y * 0.085;
  for (let i = 0; i < 5; i++) {
    const y = i * 3;
    cylinder(b, [r(y + 3), r(y)], 3, [0, y + 1.5, 0], i % 2 ? C.trim : C.red, undefined, 20);
  }
  cylinder(b, [3.4, 3.8], 3, [0, -1, 0], C.stone, undefined, 20);
  cylinder(b, [2.2, 2.2], 0.3, [0, 15.1, 0], C.dark, undefined, 20);
  cylinder(b, [1.1, 1.1], 1.9, [0, 16.2, 0], C.window, undefined, 12);
  cylinder(b, [0.1, 1.7], 1.5, [0, 17.9, 0], C.red, undefined, 20);
  return b.build();
}

/** Cottage with a porch light, 9 x 7 m. */
export function buildHouse() {
  const b = new MeshBuilder();
  prism(
    b,
    [
      [-4.5, -2],
      [4.5, -2],
      [4.5, 3.4],
      [0, 6.6],
      [-4.5, 3.4],
    ],
    7,
    C.plaster
  );
  for (const side of [1, -1]) {
    box(b, [6, 0.3, 8], [side * 2.45, 5.05, 0], C.roofBlue, [0, 0, side * -0.62]);
  }
  box(b, [1, 2.6, 1], [2.4, 6.4, -1.5], C.barn);
  box(b, [1.3, 2.4, 0.2], [0, 1.2, 3.5], C.darkWood);
  for (const x of [-2.6, 2.6]) {
    box(b, [1.5, 1.5, 0.16], [x, 1.8, 3.5], C.trim);
    box(b, [1.15, 1.15, 0.22], [x, 1.8, 3.5], C.window);
  }
  return b.build();
}

/** Round bale lying on its side, axis along X. */
export function buildBale() {
  const b = new MeshBuilder();
  const r = 0.75;
  const profile = [
    [-0.62, 0.01],
    [-0.62, 0.3],
    [-0.58, 0.32],
    [-0.62, 0.36],
    [-0.62, 0.55],
    [-0.58, 0.57],
    [-0.6, 0.62],
    [-0.5, r],
    [0.5, r],
  ];
  const mirror = profile
    .slice(0, 7)
    .reverse()
    .map(([x, y]) => [-x, y]);
  b.revolve(
    [...profile, ...mirror],
    22,
    (_i, j) => (j === 2 || j === 5 || j === 9 || j === 12 ? C.strawDark : C.straw),
    { closed: false }
  );
  for (const x of [-0.28, 0.28]) {
    b.add(new TorusGeometry(r, 0.025, 4, 22), C.trim, place([x, 0, 0], [0, Math.PI / 2, 0]));
  }
  for (let i = 1; i < b.positions.length; i += 3) b.positions[i] += r - 0.04;
  return b.build();
}

/** Three metres of fence along Z. */
export function buildFence() {
  const b = new MeshBuilder();
  b.add(new BoxGeometry(...[0.17, 1.5, 0.17]), C.wood, place([0, 0.35, -1.5], [0.03, 0, 0.04]));
  b.add(new BoxGeometry(...[0.07, 0.17, 3.15]), C.trim, place([0.08, 0.86, 0], [0.015, 0, 0]));
  b.add(new BoxGeometry(...[0.07, 0.17, 3.15]), C.trim, place([0.08, 0.45, 0], [-0.02, 0, 0]));
  return b.build();
}

/** Boost gate: wooden arch with a glowing chevron, 5.2 m wide opening. */
export function buildGate() {
  const b = new MeshBuilder();
  for (const x of [-2.9, 2.9]) {
    cylinder(b, [0.2, 0.26], 3.9, [x, 1.5, 0], C.wood, undefined, 10);
    b.add(new TorusGeometry(0.42, 0.17, 7, 16), C.straw, place([x, 0.35, 0], [Math.PI / 2, 0, 0]));
  }
  b.tube(
    [
      [-2.9, 3.3, 0],
      [-1.7, 4.15, 0],
      [0, 4.5, 0],
      [1.7, 4.15, 0],
      [2.9, 3.3, 0],
    ],
    0.2,
    18,
    9,
    C.wood
  );
  for (const z of [0.24, -0.24]) {
    for (const [x, turn] of [
      [-0.42, 0.75],
      [0.42, -0.75],
    ]) {
      box(b, [1.15, 0.24, 0.08], [x, 4.4, z], C.volt, [0, 0, turn], 0.03);
      box(b, [1.15, 0.24, 0.08], [x, 3.9, z], C.volt, [0, 0, turn], 0.03);
    }
  }
  return b.build();
}

/** Start arch over the whole road, made of bales and a banner. @param {number} halfWidth */
export function buildStartArch(halfWidth) {
  const b = new MeshBuilder();
  const x = halfWidth + 1.4;
  for (const side of [-x, x]) {
    for (let i = 0; i < 4; i++) {
      const [y, turn] = [0.5 + i * 1.12, [0, i * 0.14 - 0.2, 0]];
      box(b, [1.8, 1.1, 1.5], [side, y, 0], i % 2 ? C.straw : C.strawDark, turn, 0.14);
      for (const dx of [-0.45, 0.45]) {
        const at = [side + dx * Math.cos(turn[1]), y, -dx * Math.sin(turn[1])];
        box(b, [0.06, 1.13, 1.53], at, C.trim, turn, 0.02);
      }
    }
    cylinder(b, [0.16, 0.16], 3, [side, 6, 0], C.wood, undefined, 8);
  }
  box(b, [2 * x + 1.2, 1.7, 0.3], [0, 6.6, 0], C.barn);
  const cells = Math.floor((2 * x) / 0.7);
  for (const z of [0.17, -0.17]) {
    for (let i = 0; i < cells * 2; i++) {
      const at = [(Math.floor(i / 2) - (cells - 1) / 2) * 0.7, 6.25 + (i % 2) * 0.7, z];
      const light = (Math.floor(i / 2) + i) % 2 === 0;
      box(b, [0.7, 0.7, 0.06], at, light ? C.trim : C.dark, undefined, 0.01);
    }
  }
  return b.build();
}

/** Pickup: ribbed pumpkin. */
export function buildPumpkin() {
  const b = new MeshBuilder();
  const rings = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2;
    const rib = 1 - 0.13 * Math.abs(Math.cos(a * 4)) ** 4;
    return [
      [0.01, 0.16],
      [0.22, 0.06],
      [0.46, 0.14],
      [0.6, 0.42],
      [0.5, 0.72],
      [0.22, 0.86],
      [0.02, 0.76],
    ].flatMap(([r, y]) => [r * rib * Math.cos(a), y, r * rib * Math.sin(a)]);
  });
  b.loft(rings, C.pumpkin, { loop: true, closed: false, caps: false });
  b.tube(
    [
      [0, 0.74, 0],
      [0.03, 0.95, 0],
      [0.14, 1.06, 0],
    ],
    0.065,
    4,
    6,
    C.stem
  );
  return b.build();
}

/** Pickup: milk churn, worth more and placed on the detour. */
export function buildChurn() {
  const b = new MeshBuilder();
  cylinder(b, [0.42, 0.46], 0.9, [0, 0.45, 0], C.steel, undefined, 20);
  cylinder(b, [0.26, 0.42], 0.28, [0, 1.04, 0], C.steel, undefined, 20);
  cylinder(b, [0.26, 0.26], 0.16, [0, 1.25, 0], C.milk, undefined, 20);
  b.add(new SphereGeometry(0.27, 16, 8), C.milk, place([0, 1.33, 0], undefined, [1, 0.5, 1]));
  for (const x of [-0.42, 0.42])
    b.add(new TorusGeometry(0.13, 0.03, 6, 12), C.dark, place([x, 1, 0]));
  return b.build();
}

/** Small sailing boat. */
export function buildBoat() {
  const b = new MeshBuilder();
  const hull = [
    [-2.6, 0.1, 0.9],
    [-1.5, 0.75, 0.75],
    [0, 1, 0.7],
    [1.6, 0.9, 0.72],
    [2.4, 0.7, 0.8],
  ];
  b.loft(
    hull.map(([z, w, top]) =>
      [
        [w, top],
        [w * 0.75, 0],
        [0, -0.5],
        [-w * 0.75, 0],
        [-w, top],
      ].flatMap(([x, y]) => [x, y, z])
    ),
    C.red
  );
  cylinder(b, [0.06, 0.08], 6, [0, 3.4, -0.3], C.wood, undefined, 8);
  b.plate(
    [
      [-0.2, 1.3],
      [2.3, 1.4],
      [-0.2, 6],
    ],
    0,
    0.05,
    C.trim,
    0
  );
  b.plate(
    [
      [-0.5, 1.5],
      [-2.2, 1.2],
      [-0.5, 5.2],
    ],
    0,
    0.05,
    C.straw,
    0
  );
  return b.build();
}

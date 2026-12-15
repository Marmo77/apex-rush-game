// @ts-check
// Models of the show events and of life in the sky.
import {
  BufferGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { place } from './kart-details.js';
import { MeshBuilder } from './mesh-builder.js';
import { finish, Glow } from './palette.js';
import { buildCowBody, buildCowHead, buildCowLeg, COW_HEAD, COW_HIPS } from './props-cow.js';

/** @typedef {import('./palette.js').Finish} Finish */

const matt = (/** @type {number} */ color) => finish(color, 0.9, 0);
const lamp = (/** @type {number} */ color) => finish(color, 0.5, 0, Glow.STEADY);
const ALIEN = matt(0x6fe36a);
const BLACK = matt(0x10120f);

/** @param {MeshBuilder} b @param {number[]} p @param {number[]} r @param {Finish} f @param {number} [sides] @param {number[]} [turn] */
const ball = (b, p, r, f, sides = 14, turn) =>
  b.add(new SphereGeometry(1, sides, Math.round(sides * 0.7)), f, place(p, turn, r));

/** @param {MeshBuilder} b @param {number[][]} profile [radius, y] @param {number} sides @param {Finish} f */
const lathe = (b, profile, sides, f) =>
  b.add(
    new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r, y)),
      sides
    ),
    f
  );

/** Flying saucer, 9 m across, with its pilot. */
export function buildUfo() {
  const b = new MeshBuilder();
  lathe(
    b,
    [
      [0.01, -0.7],
      [1.6, -0.65],
      [2.6, -0.35],
      [4.5, 0.05],
    ],
    40,
    matt(0x7f8fa6)
  );
  lathe(
    b,
    [
      [4.5, 0.05],
      [4.45, 0.25],
      [3, 0.7],
      [1.7, 0.95],
    ],
    40,
    matt(0xc9d3e0)
  );
  b.add(
    new TorusGeometry(1.7, 0.14, 8, 36),
    matt(0x5b6578),
    place([0, 0.95, 0], [Math.PI / 2, 0, 0])
  );
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const color = lamp([0xd7ff2e, 0x27d3ff, 0xff3df0][i % 3]);
    ball(b, [Math.cos(a) * 3.75, 0.42, Math.sin(a) * 3.75], [0.24, 0.2, 0.24], color, 8);
  }
  b.add(
    new TorusGeometry(1.5, 0.16, 8, 32),
    lamp(0xb6ffd8),
    place([0, -0.68, 0], [Math.PI / 2, 0, 0])
  );
  ball(b, [0, 1.35, 0], [0.6, 0.72, 0.55], ALIEN, 18); // the pilot waves his eyes about
  for (const x of [-0.24, 0, 0.24]) {
    ball(b, [x, 1.6 + (x === 0 ? 0.16 : 0), -0.45], [0.14, 0.16, 0.12], matt(0xffffff), 10);
    ball(b, [x, 1.6 + (x === 0 ? 0.16 : 0), -0.55], [0.06, 0.08, 0.05], BLACK, 8);
  }
  for (const x of [-0.25, 0.25]) {
    b.tube(
      [
        [x, 1.9, 0],
        [x * 1.7, 2.3, 0],
      ],
      0.04,
      1,
      6,
      ALIEN
    );
    ball(b, [x * 1.7, 2.35, 0], [0.11, 0.11, 0.11], lamp(0xff3df0), 8);
  }
  return b.build();
}

/** The whole cow in one mesh, legs spread in surprise. */
export function buildFloatingCow() {
  const parts = [{ geometry: buildCowBody(), matrix: new Matrix4() }];
  parts.push({ geometry: buildCowHead(), matrix: place(COW_HEAD, [0.35, 0, 0]) });
  COW_HIPS.forEach(([x, y, z], i) => {
    const turn = [i < 2 ? 0.8 : -0.8, 0, Math.sign(x) * 0.35];
    parts.push({ geometry: buildCowLeg(), matrix: place([x, y, z], turn) });
  });
  return merge(parts);
}

/** @param {{geometry:any, matrix:any}[]} parts */
function merge(parts) {
  /** @type {Record<string, number[]>} */
  const data = { position: [], normal: [], aColor: [], aSurface: [] };
  /** @type {number[]} */ const index = [];
  for (const { geometry, matrix } of parts) {
    geometry.applyMatrix4(matrix);
    const base = data.position.length / 3;
    for (const name of Object.keys(data))
      data[name] = data[name].concat([...geometry.attributes[name].array]);
    for (const i of geometry.index.array) index.push(base + i);
  }
  const out = new BufferGeometry();
  for (const name of Object.keys(data)) {
    out.setAttribute(name, new Float32BufferAttribute(data[name], name === 'aSurface' ? 4 : 3));
  }
  out.setIndex(index);
  return out;
}

/** Running hen, feet at y = 0, facing -Z. */
export function buildChicken() {
  const b = new MeshBuilder();
  const [white, red, orange] = [matt(0xfffaf0), matt(0xe02b2b), matt(0xff9a2a)];
  ball(b, [0, 0.42, 0.04], [0.21, 0.21, 0.28], white, 12);
  ball(b, [0, 0.56, 0.3], [0.1, 0.2, 0.08], white, 8, [0.5, 0, 0]);
  ball(b, [0, 0.68, -0.18], [0.105, 0.17, 0.11], white, 10, [-0.15, 0, 0]);
  ball(b, [0, 0.85, -0.2], [0.03, 0.07, 0.09], red, 8);
  ball(b, [0, 0.72, -0.32], [0.035, 0.03, 0.08], orange, 6);
  for (const x of [-0.1, 0.1]) {
    ball(b, [x * 0.85, 0.76, -0.25], [0.028, 0.034, 0.02], BLACK, 6);
    ball(b, [x * 2, 0.45, 0.04], [0.05, 0.13, 0.2], matt(0xf0e6d2), 8, [0, 0, x * 2]);
    b.tube(
      [
        [x, 0.24, 0.04],
        [x, 0.02, x],
      ],
      0.022,
      1,
      5,
      orange
    );
  }
  return b.build();
}

/** Golden pumpkin with a halo. @param {() => any} pumpkin plain model */
export function gild(pumpkin) {
  const geometry = pumpkin();
  const { aColor, aSurface } = geometry.attributes;
  for (let i = 0; i < aColor.count; i++) {
    aColor.setXYZ(i, 1, 0.62, 0.06);
    aSurface.setZ(i, Glow.STEADY);
  }
  return geometry;
}

/** Striped hot-air balloon, 16 m tall, origin at the basket. */
export function buildBalloon() {
  const b = new MeshBuilder();
  const gores = 16;
  const profile = [
    [0.9, 5],
    [2.4, 7],
    [4, 9.6],
    [4.6, 12],
    [4.1, 14.2],
    [2.6, 15.8],
    [0.6, 16.5],
    [0.01, 16.5],
  ];
  for (let i = 0; i < gores; i++) {
    const points = profile.map(([r, y]) => new Vector2(r, y));
    const part = new LatheGeometry(points, 2, (i / gores) * Math.PI * 2, (Math.PI * 2) / gores);
    b.add(part, matt(i % 2 ? 0xffffff : 0xe8392f));
  }
  b.add(
    new SphereGeometry(0.75, 10, 6),
    matt(0x9a6a3c),
    place([0, 0.6, 0], undefined, [1, 0.75, 1])
  );
  for (const [x, z] of [
    [0.6, 0.6],
    [-0.6, 0.6],
    [0.6, -0.6],
    [-0.6, -0.6],
  ]) {
    b.tube(
      [
        [x * 0.9, 0.8, z * 0.9],
        [x * 1.2, 5.1, z * 1.2],
      ],
      0.04,
      1,
      4,
      matt(0x6f4a2a)
    );
  }
  return b.build();
}

/** Gull: two bent wings, flapped by scaling Y. */
export function buildGull() {
  const b = new MeshBuilder();
  const white = matt(0xffffff);
  ball(b, [0, 0, 0], [0.16, 0.14, 0.5], white, 8);
  for (const side of [1, -1]) {
    const wing = [
      [0, 0, -0.2, 0, 0, 0.25],
      [side * 0.7, 0.32, -0.14, side * 0.7, 0.32, 0.2],
      [side * 1.5, 0.14, 0.12, side * 1.5, 0.14, 0.2],
    ];
    b.loft(wing, white, { closed: false, caps: false });
    b.loft(wing, white, { closed: false, caps: false, flip: true });
  }
  return b.build();
}

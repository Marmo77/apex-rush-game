// @ts-check
// Trees, hedges and crops. Foliage is shaded as one soft volume: normals point away from the crown.
import { IcosahedronGeometry, Matrix4 } from 'three';
import { noise } from '../environment/island.js';
import { MeshBuilder } from './mesh-builder.js';
import { finish } from './palette.js';

/** Finish slot of props = how much the wind moves them. */
export const Sway = Object.freeze({ NONE: 0, TREE: 1, CROP: 2 });

const leaf = (/** @type {number} */ color, /** @type {number} */ sway = Sway.TREE) =>
  finish(color, 1, 0, 0, sway);
const BARK = finish(0x6b4a30, 1, 0);

/**
 * Lumpy ball with normals bent away from the crown centre.
 * @param {MeshBuilder} b @param {number[]} p @param {number[]} r half axes
 * @param {import('./palette.js').Finish} f @param {number[]} crown centre of the whole tree
 * @param {number} [detail] @param {number} [lumps]
 */
function blob(b, p, r, f, crown, detail = 2, lumps = 0.22) {
  const geometry = new IcosahedronGeometry(1, detail);
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const n = noise(x * 2.3 + p[0] * 7 + 40, z * 2.3 + y * 3.1 + p[1] * 5 + 40);
    const k = 1 + (n - 0.5) * 2 * lumps;
    const v = [p[0] + x * r[0] * k, p[1] + y * r[1] * k, p[2] + z * r[2] * k];
    position.setXYZ(i, v[0], v[1], v[2]);
    const out = v.map((c, a) => (c - crown[a]) * 0.6 + [x, y, z][a] * 0.8);
    const l = Math.hypot(...out);
    normal.setXYZ(i, out[0] / l, out[1] / l, out[2] / l);
  }
  b.add(geometry, f, new Matrix4());
}

/** Round broadleaf tree, 6.5 m. `fruit` = colour of apples. @param {boolean} low far version @param {number} [fruit] */
export function buildTree(low, fruit) {
  const b = new MeshBuilder();
  b.tube(
    [
      [0, -0.6, 0],
      [0.08, 1.1, 0],
      [0, 2.4, 0.05],
    ],
    0.24,
    3,
    7,
    BARK
  );
  const crown = [0, 3.6, 0];
  blob(b, [0, 3.7, 0], [2, 1.75, 2], leaf(0x5c9a33), crown, low ? 1 : 2);
  blob(b, [1.25, 3, 0.5], [1.15, 0.95, 1.15], leaf(0x4d8a2d), crown, low ? 0 : 1);
  blob(b, [-1.1, 3.1, -0.7], [1.2, 1, 1.2], leaf(0x548f2f), crown, low ? 0 : 1);
  blob(b, [0.1, 4.95, -0.2], [1.2, 1, 1.2], leaf(0x72ad3c), crown, low ? 0 : 1);
  if (fruit === undefined) return b.build();
  for (let i = 0; i < (low ? 8 : 16); i++) {
    const a = i * 2.4;
    const y = 2.5 + ((i * 7) % 16) * 0.16;
    const r = 1.95 - Math.abs(y - 3.5) * 0.35;
    const apple = new IcosahedronGeometry(0.16, 0);
    const at = new Matrix4().makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r);
    b.add(apple, finish(fruit, 0.4, 0, 0, Sway.TREE), at);
  }
  return b.build();
}

/** Slim poplar, 10 m. @param {boolean} low */
export function buildPoplar(low) {
  const b = new MeshBuilder();
  b.tube(
    [
      [0, -0.6, 0],
      [0, 1.6, 0],
    ],
    0.2,
    1,
    6,
    BARK
  );
  blob(b, [0, 5.2, 0], [1.15, 4.4, 1.15], leaf(0x3f7a35), [0, 4.5, 0], low ? 1 : 2, 0.16);
  return b.build();
}

/** Three metres of hedge along Z with flowers. @param {boolean} low */
export function buildHedge(low) {
  const b = new MeshBuilder();
  const crown = [0, 0.3, 0];
  blob(b, [0, 0.5, -0.85], [0.62, 0.72, 0.95], leaf(0x4a8430, Sway.NONE), crown, low ? 0 : 1, 0.14);
  blob(b, [0, 0.55, 0.6], [0.66, 0.78, 1.15], leaf(0x568f34, Sway.NONE), crown, low ? 0 : 1, 0.14);
  for (let i = 0; i < 5 && !low; i++) {
    const flower = new IcosahedronGeometry(0.085, 0);
    const z = -1.2 + i * 0.6;
    const at = new Matrix4().makeTranslation((i % 2 ? 1 : -1) * 0.5, 0.75 + (i % 3) * 0.16, z);
    b.add(flower, finish(i % 2 ? 0xfff2f2 : 0xf58fb0, 1, 0), at);
  }
  return b.build();
}

/** Clump of corn: crossed leaves and cobs. @param {boolean} low */
export function buildCorn(low) {
  const b = new MeshBuilder();
  for (let i = 0; i < 4; i++) {
    const [x, z] = [(i % 2) * 0.8 - 0.4, Math.floor(i / 2) * 0.8 - 0.4];
    const lean = (i - 1.5) * 0.08;
    b.tube(
      [
        [x, -0.2, z],
        [x + lean, 2.1, z + lean],
      ],
      0.035,
      1,
      4,
      leaf(0x7da63c, Sway.CROP)
    );
    for (let k = 0; k < (low ? 2 : 4); k++) {
      const a = i + k * 1.6;
      const y = 0.5 + k * 0.38;
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const blade = [
        [x, y, z, x, y + 0.14, z],
        [x + dx * 0.35, y + 0.34, z + dz * 0.35, x + dx * 0.35, y + 0.46, z + dz * 0.35],
        [x + dx * 0.75, y + 0.1, z + dz * 0.75, x + dx * 0.75, y + 0.12, z + dz * 0.75],
      ];
      b.loft(blade, leaf(0x6f9e35, Sway.CROP), { closed: false, caps: false });
      b.loft(blade, leaf(0x6f9e35, Sway.CROP), { closed: false, caps: false, flip: true });
    }
    if (low) continue;
    const cob = new IcosahedronGeometry(1, 0);
    const at = new Matrix4().makeScale(0.07, 0.17, 0.07).setPosition(x + 0.07, 1.3, z + 0.05);
    b.add(cob, finish(0xf2c230, 0.7, 0, 0, Sway.CROP), at);
  }
  return b.build();
}

/** Two sunflowers facing +Z. @param {boolean} low */
export function buildSunflower(low) {
  const b = new MeshBuilder();
  for (const [x, z, h] of [
    [-0.3, 0, 1.7],
    [0.35, 0.25, 1.35],
  ]) {
    b.tube(
      [
        [x, -0.2, z],
        [x, h, z],
      ],
      0.035,
      1,
      5,
      leaf(0x5f8f30, Sway.CROP)
    );
    const head = new Matrix4().makeTranslation(x, h, z + 0.06);
    const disc = new IcosahedronGeometry(1, low ? 0 : 1).scale(0.36, 0.36, 0.05);
    b.add(disc, finish(0xffbf1f, 0.9, 0, 0, Sway.CROP), head);
    const seeds = new IcosahedronGeometry(1, low ? 0 : 1).scale(0.18, 0.18, 0.09);
    b.add(seeds, finish(0x4a2c14, 1, 0, 0, Sway.CROP), head);
  }
  return b.build();
}

/** Puffy cloud, 1 unit = 1 m; scale it up. */
export function buildCloud() {
  const b = new MeshBuilder();
  const white = finish(0xffffff, 1, 0);
  const puffs = [
    [0, 0, 0, 10],
    [9, -1, 2, 7.5],
    [-9, -1.5, -1, 8],
    [3, 4, -2, 7],
    [-4, 3, 3, 6.5],
    [16, -3, 0, 4.5],
    [-16, -3, 1, 4.5],
  ];
  for (const [x, y, z, r] of puffs) {
    blob(b, [x, y, z], [r, r * 0.72, r], white, [0, -3, 0], 2, 0.08);
  }
  return b.build();
}

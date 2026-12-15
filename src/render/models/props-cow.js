// @ts-check
// Cow: body, legs (swinging in pairs) and head are separate so that it can walk and look around.
// Faces -Z, feet at y = 0.
import { SphereGeometry } from 'three';
import { noise } from '../environment/island.js';
import { place } from './kart-details.js';
import { MeshBuilder } from './mesh-builder.js';
import { finish } from './palette.js';
import { range, sectionRing, stationAt } from './sections.js';

const matt = (/** @type {number} */ color) => finish(color, 0.9, 0);
const WHITE = matt(0xf7f1e6);
const BLACK = matt(0x2b2523);
const PINK = matt(0xf0a39c);
const HORN = matt(0xe8d8b0);
const HOOF = matt(0x40342c);
const EYE = finish(0x120d0b, 0.2, 0);
const BELL = finish(0xe9b93a, 0.35, 0.8);

export const COW_HEAD = [0, 1.42, -0.95];
export const COW_HIPS = [
  [-0.27, 0.78, -0.62],
  [0.27, 0.78, -0.62],
  [-0.27, 0.78, 0.66],
  [0.27, 0.78, 0.66],
];

/** [z, x, halfWidth, bottom, top, exponent top, exponent bottom] */
const TRUNK = [
  [-1, 0, 0.2, 0.95, 1.42, 2, 2],
  [-0.75, 0, 0.4, 0.68, 1.5, 2.3, 2.2],
  [-0.2, 0, 0.5, 0.58, 1.46, 2.3, 2.3],
  [0.4, 0, 0.52, 0.58, 1.46, 2.4, 2.3],
  [0.85, 0, 0.42, 0.74, 1.48, 2.4, 2.2],
  [1.05, 0, 0.2, 0.95, 1.34, 2, 2],
];

/** Holstein patches: thresholded noise in body space. @param {number} _i @param {number} _j @param {{x:number, y:number, z:number}} p */
const patches = (_i, _j, p) =>
  noise(p.x * 1.7 + 11, p.z * 1.9 + p.y * 1.2 + 23) > 0.56 ? BLACK : WHITE;

/** @param {MeshBuilder} b @param {number[]} p @param {number[]} r @param {import('./palette.js').Finish} f @param {number[]} [turn] */
const ball = (b, p, r, f, turn) => {
  const sides = Math.max(...r) > 0.15 ? 12 : 8;
  b.add(new SphereGeometry(1, sides, (sides * 2) / 3), f, place(p, turn, r));
};

export function buildCowBody() {
  const b = new MeshBuilder();
  b.loft(
    range(-1, 1.05, 18).map((z) => sectionRing(stationAt(TRUNK, z), 22)),
    patches
  );
  ball(b, [0, 0.62, 0.5], [0.24, 0.16, 0.27], PINK);
  for (const [x, z] of [
    [-0.1, 0.4],
    [0.1, 0.4],
    [-0.1, 0.6],
    [0.1, 0.6],
  ]) {
    b.tube(
      [
        [x, 0.52, z],
        [x, 0.42, z],
      ],
      0.03,
      1,
      6,
      PINK
    );
  }
  b.tube(
    [
      [0, 1.3, 1.02],
      [0, 1.2, 1.2],
      [0.03, 0.85, 1.24],
      [0, 0.6, 1.22],
    ],
    0.03,
    8,
    6,
    WHITE
  );
  ball(b, [0, 0.54, 1.22], [0.06, 0.13, 0.06], BLACK);
  return b.build();
}

/** Leg hanging down from the hip. */
export function buildCowLeg() {
  const b = new MeshBuilder();
  b.revolve(
    [
      [0.1, 0.02],
      [0.1, 0.15],
      [-0.35, 0.1],
      [-0.6, 0.085],
      [-0.62, 0.02],
    ],
    10,
    WHITE,
    { closed: false }
  );
  b.revolve(
    [
      [-0.6, 0.02],
      [-0.6, 0.1],
      [-0.77, 0.12],
      [-0.78, 0.02],
    ],
    10,
    HOOF,
    { closed: false }
  );
  for (const data of [b.positions, b.normals]) {
    for (let i = 0; i < data.length; i += 3) [data[i], data[i + 1]] = [-data[i + 1], data[i]];
  }
  return b.build();
}

/** Head around the neck joint: snout, ears, horns, eyes, bell. */
export function buildCowHead() {
  const b = new MeshBuilder();
  b.tube(
    [
      [0, -0.12, 0.18],
      [0, 0.06, -0.12],
    ],
    0.21,
    2,
    14,
    BLACK
  );
  ball(b, [0, 0.16, -0.28], [0.22, 0.25, 0.28], WHITE);
  ball(b, [0.13, 0.22, -0.3], [0.14, 0.17, 0.2], BLACK);
  ball(b, [0, 0, -0.55], [0.19, 0.15, 0.17], PINK, [0.2, 0, 0]);
  b.mirrored(() => {
    ball(b, [0.085, 0.03, -0.7], [0.032, 0.04, 0.02], BLACK);
    ball(b, [0.125, 0.25, -0.5], [0.062, 0.085, 0.045], WHITE, [0, -0.35, 0]);
    ball(b, [0.137, 0.25, -0.535], [0.034, 0.052, 0.025], EYE, [0, -0.35, 0]);
    ball(b, [0.33, 0.22, -0.16], [0.17, 0.085, 0.04], BLACK, [0, 0.35, -0.2]);
    b.tube(
      [
        [0.11, 0.36, -0.2],
        [0.22, 0.44, -0.21],
        [0.25, 0.57, -0.24],
      ],
      0.032,
      6,
      7,
      HORN
    );
  });
  ball(b, [0, 0.42, -0.3], [0.11, 0.06, 0.1], WHITE);
  b.add(new SphereGeometry(0.09, 10, 8), BELL, place([0, -0.28, -0.04], undefined, [1, 1.1, 1]));
  return b.build();
}

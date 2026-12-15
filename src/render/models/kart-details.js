// @ts-check
// Everything bolted to the bodywork: wings, suspension, halo, driver, mirrors, exhausts.
import { Euler, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { insideTub } from './kart-body.js';
import { FINISH } from './palette.js';
import { airfoilRing, range } from './sections.js';

/** @typedef {import('./mesh-builder.js').MeshBuilder} MeshBuilder */
/** @typedef {import('./kart-body.js').Detail} Detail */
/** @typedef {import('./palette.js').Finish} Finish */

/** Exhaust tips in model space; flames start here. */
export const EXHAUSTS = [
  [0.095, 0.505, 1.5],
  [-0.095, 0.505, 1.5],
];

/** @param {number[]} p @param {number[]} [r] euler @param {number[]} [s] scale */
export const place = (p, r = [0, 0, 0], s = [1, 1, 1]) =>
  new Matrix4().compose(
    new Vector3(...p),
    new Quaternion().setFromEuler(new Euler(...r)),
    new Vector3(...s)
  );

/** @param {MeshBuilder} b @param {Detail} d @param {number[]} size @param {number} radius @param {Finish} f @param {any} matrix */
export function box(b, d, size, radius, f, matrix) {
  b.add(new RoundedBoxGeometry(size[0], size[1], size[2], d(2, 1), radius), f, matrix);
}

/** @param {MeshBuilder} b @param {Detail} d @param {number[]} p @param {number[]} r half axes @param {Finish} f @param {number[]} [turn] */
function ball(b, d, p, r, f, turn) {
  const big = Math.max(...r) > 0.05 ? 1 : 0.5; // small parts need fewer segments
  b.add(new SphereGeometry(1, d(20 * big, 5), d(14 * big, 3)), f, place(p, turn, r));
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addFrontWing(b, d) {
  const profile = d(9, 3);
  const span = range(-0.95, 0.95, d(20, 4));
  b.loft(
    span.map((x) => {
      const u = Math.abs(x) / 0.95;
      return airfoilRing(
        { x, y: 0.112 - 0.018 * u, z: -1.745 + 0.05 * u * u, chord: 0.18, angle: 0.06 },
        profile
      );
    }),
    (_i, _j, p) => (Math.abs(p.x) > 0.62 ? FINISH.primary : FINISH.carbon)
  );
  b.mirrored(() => {
    for (const [
      y,
      z,
      chord,
      angle,
      f,
    ] of /** @type {[number, number, number, number, Finish][]} */ ([
      [0.142, -1.625, 0.11, 0.34, FINISH.primary],
      [0.182, -1.56, 0.085, 0.55, FINISH.accent],
    ])) {
      const rings = range(0.15, 0.945, d(10, 2)).map((x) => {
        const u = (x - 0.15) / 0.8;
        return airfoilRing(
          { x, y: y - 0.014 * u, z: z + 0.03 * u * u, chord: chord * (0.7 + 0.3 * u), angle },
          profile
        );
      });
      b.loft(rings, f);
    }
    b.plate(
      [
        [-1.76, 0.06],
        [-1.47, 0.06],
        [-1.47, 0.225],
        [-1.53, 0.265],
        [-1.68, 0.2],
        [-1.76, 0.12],
      ],
      0.955,
      0.016,
      FINISH.secondary
    );
    b.plate(
      [
        [-1.66, 0.1],
        [-1.56, 0.11],
        [-1.52, 0.23],
        [-1.62, 0.23],
      ],
      0.07,
      0.014,
      FINISH.carbon
    );
  });
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addRearWing(b, d) {
  const profile = d(9, 3);
  const span = range(-0.605, 0.605, d(14, 2));
  const main = { y: 0.895, z: 1.36, chord: 0.24, angle: 0.16 };
  const flap = { y: 0.955, z: 1.565, chord: 0.115, angle: 0.62 };
  const beam = { y: 0.6, z: 1.43, chord: 0.12, angle: 0.3 };
  const wing = (/** @type {typeof main} */ o) =>
    span.map((x) => airfoilRing({ ...o, x, y: o.y - 0.02 * (1 - (x / 0.6) ** 2) }, profile));
  b.loft(wing(main), FINISH.carbon);
  b.loft(wing(flap), (_i, _j, p) => (Math.abs(p.x) > 0.4 ? FINISH.secondary : FINISH.primary));
  b.loft(wing(beam), FINISH.carbon);
  b.mirrored(() => {
    const plate = [
      [1.32, 0.94],
      [1.36, 1.03],
      [1.68, 1.05],
      [1.69, 0.8],
      [1.62, 0.7],
      [1.6, 0.54],
      [1.42, 0.54],
      [1.4, 0.74],
    ];
    b.plate(plate, 0.612, 0.018, FINISH.primary);
    for (let i = 0; i < 3; i++) {
      const y = 0.985 - 0.024 * i; // endplate louvres
      box(b, d, [0.022, 0.009, 0.15 - 0.02 * i], 0.003, FINISH.carbonMatt, place([0.612, y, 1.49]));
    }
    box(b, d, [0.02, 0.2, 0.014], 0.004, FINISH.brakeLight, place([0.612, 0.92, 1.692]));
    b.tube(
      [
        [0.07, 0.42, 1.3],
        [0.07, 0.66, 1.31],
        [0.07, 0.86, 1.36],
        [0.07, 0.9, 1.44],
      ],
      0.013,
      d(12, 3),
      d(6, 3),
      FINISH.carbon
    );
  });
  box(b, d, [0.062, 0.13, 0.03], 0.012, FINISH.brakeLight, place([0, 0.42, 1.478]));
  box(b, d, [0.15, 0.1, 0.1], 0.02, FINISH.carbonMatt, place([0, 0.325, 1.42]));
}

/** Wishbones, push rods and track rods of the right side; inner ends sit inside the bodywork. */
// prettier-ignore
const RODS = [
  [[0.73, 0.4, -1.15], [0.07, 0.37, -1.36]], [[0.73, 0.4, -1.15], [0.1, 0.44, -0.94]],
  [[0.73, 0.21, -1.15], [0.1, 0.21, -1.38]], [[0.73, 0.21, -1.15], [0.14, 0.18, -0.92]],
  [[0.7, 0.23, -1.14], [0.07, 0.42, -1.12]], [[0.73, 0.32, -1.24], [0.1, 0.31, -1.28]],
  [[0.62, 0.4, 1.05], [0.16, 0.42, 0.82]], [[0.62, 0.4, 1.05], [0.06, 0.4, 1.28]],
  [[0.62, 0.21, 1.05], [0.2, 0.17, 0.76]], [[0.62, 0.21, 1.05], [0.06, 0.25, 1.32]],
  [[0.6, 0.24, 1.07], [0.08, 0.46, 1.1]],
];

/** @param {MeshBuilder} b @param {Detail} d */
export function addSuspension(b, d) {
  b.mirrored(() => {
    for (const rod of RODS) {
      b.tube(rod, 0.0115, 1, d(6, 3), FINISH.carbon);
      const joint = range(0, 1, 60)
        .map((u) => rod[0].map((v, i) => v + (rod[1][i] - v) * u))
        .find(insideTub);
      if (joint) ball(b, d, joint, [0.02, 0.019, 0.034], FINISH.carbonMatt);
    }
    b.tube(
      [
        [0.64, 0.31, 1.05],
        [0.1, 0.31, 1.05],
      ],
      0.022,
      1,
      d(8, 4),
      FINISH.darkMetal
    );
    for (const [x, z] of [
      [0.725, -1.15],
      [0.6, 1.05],
    ]) {
      box(b, d, [0.07, 0.25, 0.17], 0.025, FINISH.carbonMatt, place([x, 0.31, z])); // upright and duct
    }
  });
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addHalo(b, d) {
  const hoop = [
    [0.235, 0.5, 0.76],
    [0.262, 0.6, 0.68],
    [0.292, 0.79, 0.5],
    [0.285, 0.915, 0.2],
    [0.185, 0.95, -0.06],
    [0, 0.955, -0.145],
  ];
  const left = hoop
    .slice(0, -1)
    .map(([x, y, z]) => [-x, y, z])
    .reverse();
  b.mirrored(() =>
    ball(b, d, [0.258, 0.592, 0.69], [0.045, 0.026, 0.06], FINISH.carbonMatt, [0.5, 0, 0])
  );
  b.tube([...hoop, ...left], 0.027, d(48, 12), d(10, 5), FINISH.carbon);
  b.tube(
    [
      [0, 0.61, -0.36],
      [0, 0.78, -0.27],
      [0, 0.945, -0.15],
    ],
    0.021,
    d(10, 3),
    d(8, 4),
    FINISH.carbon
  );
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addExhausts(b, d) {
  const profile = [
    [0, 0.02],
    [0, 0.036],
    [0.13, 0.042],
    [0.15, 0.046],
    [0.153, 0.043],
    [0.15, 0.039],
    [0.02, 0.03],
  ];
  for (const [x, y, z] of EXHAUSTS) {
    const start = b.positions.length / 3;
    b.revolve(profile, d(20, 8), (_i, j) => (j < 4 ? FINISH.titanium : FINISH.exhaust));
    // Revolved along +X: turn the axis to +Z and move the tip to the exhaust position.
    for (let i = start; i < b.positions.length / 3; i++) {
      for (const data of [b.positions, b.normals]) {
        const [px, py, pz] = data.slice(3 * i, 3 * i + 3);
        const move = data === b.positions ? 1 : 0;
        data[3 * i] = -pz + x * move;
        data[3 * i + 1] = py + y * move;
        data[3 * i + 2] = px + (z - 0.153) * move;
      }
    }
  }
}

/** @param {MeshBuilder} b @param {Detail} d */
export function addMirrors(b, d) {
  b.mirrored(() => {
    ball(b, d, [0.262, 0.597, -0.2], [0.03, 0.014, 0.02], FINISH.carbonMatt, [0, 0, -0.6]);
    b.tube(
      [
        [0.24, 0.57, -0.2],
        [0.38, 0.65, -0.21],
        [0.44, 0.67, -0.21],
      ],
      0.009,
      d(6, 2),
      d(5, 3),
      FINISH.carbon
    );
    box(
      b,
      d,
      [0.14, 0.065, 0.05],
      0.022,
      FINISH.primary,
      place([0.485, 0.682, -0.215], [0, -0.12, 0])
    );
    box(
      b,
      d,
      [0.116, 0.046, 0.006],
      0.003,
      FINISH.mirror,
      place([0.482, 0.682, -0.188], [0, -0.12, 0])
    );
  });
}

/** Torso, arms, belts and seat; the head is a separate animated part. @param {MeshBuilder} b @param {Detail} d */
export function addDriver(b, d) {
  ball(b, d, [0, 0.56, 0.3], [0.185, 0.2, 0.13], FINISH.suit, [-0.25, 0, 0]);
  ball(b, d, [0, 0.69, 0.3], [0.205, 0.072, 0.09], FINISH.suit);
  box(b, d, [0.36, 0.42, 0.09], 0.035, FINISH.carbonMatt, place([0, 0.56, 0.45], [-0.22, 0, 0]));
  box(b, d, [0.3, 0.15, 0.1], 0.035, FINISH.carbonMatt, place([0, 0.8, 0.545]));
  b.mirrored(() => {
    b.tube(
      [
        [0.175, 0.69, 0.28],
        [0.158, 0.6, 0.1],
        [0.14, 0.57, -0.02],
        [0.1, 0.61, -0.1],
      ],
      0.04,
      d(12, 4),
      d(9, 5),
      FINISH.suit
    );
    ball(b, d, [0.1, 0.612, -0.112], [0.04, 0.048, 0.04], FINISH.glove);
    b.tube(
      [
        [0.085, 0.765, 0.3],
        [0.08, 0.735, 0.19],
        [0.06, 0.6, 0.15],
      ],
      0.012,
      d(8, 3),
      d(5, 3),
      FINISH.belt
    );
  });
}

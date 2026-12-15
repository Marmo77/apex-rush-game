// @ts-check
// The eight drivers, as oversized cartoon heads on the neck pivot. Forward is -Z; the chase camera
// sees them from behind, so each one has its own silhouette: ears, horns, comb, neck.
import { AnimalBuilder, fur, Loose } from './animal-kit.js';
import { finish } from './palette.js';

const PINK = finish(0xf2a09b, 0.55, 0);
const TONGUE = finish(0xee5f73, 0.35, 0);
const HORN = finish(0xe9d9b4, 0.5, 0);
const DARK = fur(0x2a2322);
const ORANGE = finish(0xff8a14, 0.45, 0);

/** @param {AnimalBuilder} b */
function cow(b) {
  const [white, black] = [fur(0xfbf5ea), fur(0x2b2523)];
  b.ball([0, 0.2, 0.01], [0.19, 0.19, 0.2], white);
  b.ball([0.085, 0.25, 0.015], [0.135, 0.145, 0.175], black);
  b.ball([-0.1, 0.17, 0.08], [0.11, 0.12, 0.13], black);
  b.ball([0, 0.13, -0.17], [0.145, 0.11, 0.12], PINK);
  b.ball([0, 0.36, -0.04], [0.085, 0.05, 0.09], white, [0.3, 0, 0]);
  b.mirrored(() => {
    b.ball([0.055, 0.155, -0.282], [0.026, 0.032, 0.014], DARK);
    b.horn(
      [
        [0.1, 0.33, 0, 0.034],
        [0.17, 0.39, 0, 0.03],
        [0.2, 0.47, -0.015, 0.02],
        [0.185, 0.52, -0.03, 0.01],
      ],
      HORN
    );
  });
  b.eyes([0.085, 0.255, -0.15], 0.058, { look: [0.32, -0.1] });
  b.goggles([0, 0.3, 0.02], [0.185, 0.185], 0.12);
  b.rigid();
  b.mirrored(() => b.ball([0.27, 0.25, 0.05], [0.125, 0.062, 0.03], black, [0, 0.3, -0.25]));
  b.mark(Loose.FLOP, (x) => (Math.abs(x) - 0.17) / 0.22);
  b.tongue([0.06, 0.075, -0.2], 0.12, TONGUE);
}

/** @param {AnimalBuilder} b */
function pig(b) {
  const skin = fur(0xf7aeb0);
  const deep = finish(0xe98a90, 0.6, 0);
  b.ball([0, 0.19, 0.01], [0.215, 0.195, 0.205], skin);
  b.ball([0, 0.15, -0.19], [0.1, 0.082, 0.075], skin);
  b.ball([0, 0.15, -0.262], [0.092, 0.075, 0.022], deep);
  b.mirrored(() => {
    b.ball([0.034, 0.152, -0.283], [0.017, 0.028, 0.01], DARK);
    b.ball([0.15, 0.12, -0.12], [0.07, 0.06, 0.06], deep);
  });
  b.eyes([0.085, 0.25, -0.16], 0.048, { look: [0.2, 0.1], lid: 0.25, lidColor: skin });
  b.goggles([0, 0.29, 0.02], [0.2, 0.19], 0.2);
  b.rigid();
  b.mirrored(() => {
    b.ball([0.16, 0.385, 0.02], [0.085, 0.115, 0.03], skin, [-0.25, 0.2, -0.6]);
    b.ball([0.165, 0.385, 0.002], [0.055, 0.08, 0.022], deep, [-0.25, 0.2, -0.6]);
  });
  b.mark(Loose.FLOP, (_x, y) => (y - 0.31) / 0.17);
}

/** @param {AnimalBuilder} b */
function sheep(b) {
  const [face, wool] = [fur(0x3a3233), fur(0xfaf6ec)];
  b.ball([0, 0.18, -0.06], [0.125, 0.145, 0.165], face);
  b.ball([0, 0.125, -0.17], [0.085, 0.075, 0.085], face);
  b.mirrored(() => b.ball([0.032, 0.14, -0.247], [0.014, 0.017, 0.01], PINK));
  b.eyes([0.07, 0.22, -0.18], 0.05, { look: [0.35, 0.05] });
  b.rigid();
  const puffs = [
    [0, 0.33, -0.03, 0.12],
    [0.1, 0.31, 0.02, 0.11],
    [-0.1, 0.31, 0.02, 0.11],
    [0, 0.28, 0.12, 0.15],
    [0.14, 0.2, 0.1, 0.12],
    [-0.14, 0.2, 0.1, 0.12],
    [0.08, 0.1, 0.13, 0.12],
    [-0.08, 0.1, 0.13, 0.12],
    [0, 0.37, 0.07, 0.1],
  ];
  for (const [x, y, z, r] of puffs) b.ball([x, y, z], [r, r, r], wool);
  b.mark(Loose.WOOL, () => 1);
  b.mirrored(() => b.ball([0.2, 0.22, -0.04], [0.1, 0.045, 0.03], face, [0, 0.3, -0.45]));
  b.mark(Loose.FLOP, (x) => (Math.abs(x) - 0.14) / 0.14);
  b.goggles([0, 0.3, 0.04], [0.225, 0.235], 0.14);
}

/** @param {AnimalBuilder} b */
function hen(b) {
  const [white, red] = [fur(0xfffaf0), finish(0xe02b2b, 0.5, 0)];
  b.ball([0, 0.06, 0.02], [0.13, 0.14, 0.14], white);
  b.ball([0, 0.17, 0.01], [0.115, 0.14, 0.125], white);
  b.ball([0, 0.28, -0.01], [0.135, 0.13, 0.145], white);
  b.cone([0, 0.265, -0.2], 0.052, 0.15, ORANGE, [-Math.PI / 2 - 0.1, 0, 0]);
  b.eyes([0.095, 0.315, -0.09], 0.05, { look: [-0.2, 0], pupil: [0.36, 0.36] });
  b.goggles([0, 0.365, 0.01], [0.135, 0.145], 0.22);
  b.rigid();
  for (const [y, z, r] of [
    [0.415, -0.085, 0.045],
    [0.45, -0.02, 0.058],
    [0.435, 0.055, 0.052],
    [0.39, 0.11, 0.04],
  ]) {
    b.ball([0, y, z], [0.022, r, r * 0.85], red);
  }
  b.mark(Loose.FLOP, (_x, y) => (y - 0.4) / 0.2);
  b.mirrored(() => b.ball([0.028, 0.185, -0.165], [0.02, 0.048, 0.024], red));
  b.mark(Loose.FLOP, (_x, y) => (0.22 - y) / 0.12);
}

/** @param {AnimalBuilder} b */
function goat(b) {
  const [tan, light] = [fur(0xc79a68), fur(0xf3e6cd)];
  b.ball([0, 0.21, 0.02], [0.155, 0.165, 0.175], tan);
  b.ball([0, 0.15, -0.14], [0.095, 0.095, 0.15], light, [0.2, 0, 0]);
  b.ball([0, 0.135, -0.275], [0.05, 0.035, 0.02], DARK);
  b.eyes([0.095, 0.26, -0.11], 0.052, {
    look: [-0.1, 0],
    lid: 0.2,
    lidColor: tan,
    pupil: [0.62, 0.24],
  });
  b.mirrored(() => {
    b.horn(
      [
        [0.065, 0.34, 0, 0.042],
        [0.1, 0.45, 0.03, 0.037],
        [0.135, 0.5, 0.12, 0.031],
        [0.16, 0.48, 0.22, 0.024],
        [0.17, 0.41, 0.28, 0.014],
      ],
      finish(0x6b5a48, 0.6, 0)
    );
  });
  b.goggles([0, 0.285, 0.02], [0.155, 0.165], 0.16);
  b.rigid();
  b.mirrored(() => b.ball([0.22, 0.24, 0.05], [0.1, 0.042, 0.026], tan, [0, 0.35, -0.5]));
  b.mark(Loose.FLOP, (x) => (Math.abs(x) - 0.15) / 0.16);
  b.cone([0, 0.0, -0.19], 0.045, 0.2, light, [Math.PI, 0, 0]);
  b.mark(Loose.FLOP, (_x, y) => (0.09 - y) / 0.2);
}

/** @param {AnimalBuilder} b */
function duck(b) {
  const yellow = fur(0xffd21f);
  b.ball([0, 0.05, 0.02], [0.14, 0.1, 0.14], yellow);
  b.ball([0, 0.22, 0], [0.185, 0.185, 0.19], yellow);
  b.ball([0, 0.175, -0.2], [0.115, 0.032, 0.125], ORANGE, [0.12, 0, 0]);
  b.eyes([0.085, 0.275, -0.145], 0.055, { look: [0.1, 0.2] });
  b.goggles([0, 0.315, 0.01], [0.18, 0.18], 0.16);
  b.rigid();
  b.ball([0, 0.145, -0.185], [0.095, 0.02, 0.1], finish(0xe06a00, 0.5, 0), [-0.05, 0, 0]);
  b.mark(Loose.JAW, (_x, _y, z) => (-0.1 - z) / 0.2);
  b.horn(
    [
      [0, 0.39, 0.02, 0.028],
      [0, 0.45, 0.06, 0.022],
      [0, 0.47, 0.13, 0.012],
    ],
    yellow
  );
  b.horn(
    [
      [0.02, 0.39, 0.05, 0.026],
      [0.05, 0.43, 0.1, 0.018],
      [0.06, 0.43, 0.16, 0.01],
    ],
    yellow
  );
  b.mark(Loose.FLOP, (_x, y) => (y - 0.38) / 0.12);
}

/** @param {AnimalBuilder} b */
function llama(b) {
  const [cream, dark] = [fur(0xf1dfbd), fur(0xd3b487)];
  for (const [y, z, r] of [
    [0.0, 0.05, 0.125],
    [0.1, 0.045, 0.115],
    [0.2, 0.03, 0.108],
    [0.3, 0.015, 0.105],
  ]) {
    b.ball([0, y, z], [r, r * 1.05, r], cream);
  }
  b.ball([0, 0.41, -0.02], [0.12, 0.12, 0.14], cream);
  b.ball([0, 0.375, -0.145], [0.075, 0.065, 0.095], dark);
  b.ball([0, 0.395, -0.235], [0.034, 0.022, 0.014], DARK);
  for (const [x, z] of [
    [0, -0.07],
    [0.055, -0.02],
    [-0.055, -0.02],
    [0, 0.04],
  ]) {
    b.ball([x, 0.525, z], [0.065, 0.06, 0.065], cream);
  }
  b.eyes([0.082, 0.435, -0.105], 0.046, { look: [0.1, -0.05], lid: 0.55, lidColor: dark });
  b.mirrored(() => b.ball([0.085, 0.57, 0.03], [0.03, 0.1, 0.028], dark, [0.1, 0, -0.18]));
  b.ball([0, 0.16, 0.03], [0.13, 0.026, 0.135], finish(0xe8395a, 0.8, 0));
  b.mark(Loose.NECK, (_x, y) => (Math.max(0, y) / 0.55) ** 1.5);
}

/** @param {AnimalBuilder} b */
function donkey(b) {
  const [grey, pale] = [fur(0x8f8d94), fur(0xf2ece2)];
  b.ball([0, 0.21, 0.03], [0.155, 0.17, 0.17], grey);
  b.ball([0, 0.16, -0.12], [0.115, 0.105, 0.15], grey, [0.18, 0, 0]);
  b.ball([0, 0.135, -0.21], [0.118, 0.095, 0.095], pale);
  b.mirrored(() => b.ball([0.05, 0.17, -0.292], [0.018, 0.024, 0.012], DARK));
  for (let i = -2; i <= 2; i++)
    b.ball([i * 0.026, 0.078, -0.272], [0.0135, 0.024, 0.012], finish(0xfffdf2, 0.2, 0));
  b.eyes([0.09, 0.275, -0.115], 0.054, { look: [0.25, 0.1] });
  for (const [y, z] of [
    [0.385, -0.03],
    [0.38, 0.05],
    [0.335, 0.13],
    [0.26, 0.18],
  ]) {
    b.ball([0, y, z], [0.03, 0.055, 0.055], DARK);
  }
  b.goggles([0, 0.325, 0.03], [0.145, 0.155], 0.16);
  b.rigid();
  b.ball([0, 0.062, -0.205], [0.09, 0.034, 0.08], pale);
  b.mark(Loose.JAW, () => 1);
  b.mirrored(() => {
    b.ball([0.11, 0.49, 0.05], [0.046, 0.17, 0.032], grey, [0.05, 0, -0.22]);
    b.ball([0.112, 0.49, 0.03], [0.028, 0.135, 0.022], PINK, [0.05, 0, -0.22]);
  });
  b.mark(Loose.FLOP, (_x, y) => (y - 0.33) / 0.3);
}

/** Same order as data/drivers.json. */
const BUILDERS = [cow, pig, sheep, hen, goat, duck, llama, donkey];
export const ANIMAL_COUNT = BUILDERS.length;

/** @param {number} driver @param {boolean} fine */
export function buildAnimal(driver, fine) {
  const b = new AnimalBuilder(fine);
  BUILDERS[driver](b);
  return b.build();
}

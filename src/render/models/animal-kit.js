// @ts-check
// Building blocks of the animal drivers. Vertices carry a "loose" weight, so ears, tongues and
// wool are moved by the kart shader and cost no CPU work per frame.
import { ConeGeometry, Float32BufferAttribute, SphereGeometry, TorusGeometry } from 'three';
import { place } from './kart-details.js';
import { MeshBuilder } from './mesh-builder.js';
import { finish, FINISH } from './palette.js';

/** @typedef {import('./palette.js').Finish} Finish */

/** Motion of loose parts, see LOOSE_GLSL in kart-material.js. */
export const Loose = Object.freeze({ NONE: 0, FLOP: 1, TONGUE: 2, WOOL: 3, NECK: 4, JAW: 5 });

export const fur = (/** @type {number} */ color) => finish(color, 0.92, 0);
const WHITE = finish(0xffffff, 0.25, 0);
const BLACK = finish(0x0b0909, 0.12, 0);
const LENS = finish(0x86d7ff, 0.08, 0.5);
// Sphere sides per metre of radius, min, max: heads stay within 4k triangles near, 600 far.
const FINE_SIDES = [110, 8, 20];
const FAR_SIDES = [40, 4, 7];
const FAR_MIN = 0.035; // m, smaller parts are dropped far away

export class AnimalBuilder extends MeshBuilder {
  /** @param {boolean} fine full detail or the far version */
  constructor(fine) {
    super();
    this.fine = fine;
    /** @type {number[]} */
    this.loose = [];
  }

  /** Marks everything added since the last call. @param {number} type @param {(x:number, y:number, z:number) => number} weight 0..1 */
  mark(type, weight) {
    for (let i = this.loose.length / 2; i < this.positions.length / 3; i++) {
      const [x, y, z] = this.positions.slice(3 * i, 3 * i + 3);
      this.loose.push(type, Math.max(0, Math.min(1, weight(x, y, z))));
    }
  }

  /** Marks everything added since the last call as rigid. */
  rigid() {
    this.mark(Loose.NONE, () => 0);
  }

  /** @param {number[]} p @param {number[]} r half axes @param {Finish} f @param {number[]} [turn] */
  ball(p, r, f, turn) {
    const size = Math.max(...r);
    if (!this.fine && size < FAR_MIN) return;
    const [k, lo, hi] = this.fine ? FINE_SIDES : FAR_SIDES;
    const sides = Math.max(lo, Math.min(hi, Math.round(size * k)));
    this.add(
      new SphereGeometry(1, sides, Math.max(3, Math.round(sides * 0.6))),
      f,
      place(p, turn, r)
    );
  }

  /** @param {number[]} p @param {number} radius @param {number} height @param {Finish} f @param {number[]} turn */
  cone(p, radius, height, f, turn) {
    this.add(new ConeGeometry(radius, height, this.fine ? 14 : 6, 1), f, place(p, turn));
  }

  /** Rod through points with a changing radius. @param {number[][]} points [x, y, z, radius] @param {Finish} f */
  horn(points, f) {
    const steps = points.length - 1;
    for (let i = 0; i < steps; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const radius = (a[3] + b[3]) / 2;
      this.tube([a.slice(0, 3), b.slice(0, 3)], radius, 1, this.fine ? 7 : 4, f);
      if (i > 0) this.ball(a.slice(0, 3), [radius, radius, radius], f);
    }
  }

  /** Flat tongue from the mouth towards -Z. @param {number[]} p root @param {number} length @param {Finish} f */
  tongue(p, length, f) {
    const steps = this.fine ? 8 : 3;
    const rings = Array.from({ length: steps + 1 }, (_, i) => {
      const u = i / steps;
      const width = 0.05 * Math.sqrt(Math.max(0.02, 1 - u ** 4)) * (0.8 + 0.4 * u);
      return Array.from({ length: 8 }, (_unused, k) => {
        const a = (k / 8) * Math.PI * 2;
        return [p[0] + Math.cos(a) * width, p[1] + Math.sin(a) * 0.012, p[2] - u * length];
      }).flat();
    });
    this.loft(rings, f);
    this.mark(Loose.TONGUE, (_x, _y, z) => (p[2] - z) / length);
  }

  /** Two eyes. @param {number[]} p right eye @param {number} r @param {{look?: number[], lid?: number, lidColor?: Finish, pupil?: number[]}} [options] */
  eyes(p, r, { look = [0.1, 0], lid = 0, lidColor = WHITE, pupil = [0.5, 0.5] } = {}) {
    for (const side of [1, -1]) {
      const c = [p[0] * side, p[1], p[2]];
      this.ball(c, [r, r * 1.12, r], WHITE);
      const q = [c[0] - look[0] * r * side, c[1] + look[1] * r, c[2] - r * 0.72];
      this.ball(q, [r * pupil[0], r * pupil[1], r * 0.42], BLACK);
      if (this.fine) {
        this.ball(
          [q[0] + r * 0.16, q[1] + r * 0.2, q[2] - r * 0.36],
          [r * 0.14, r * 0.14, r * 0.1],
          WHITE
        );
      }
      if (lid > 0) {
        const at = [c[0], c[1] + r * (0.95 - lid), c[2] - r * 0.02];
        this.ball(at, [r * 1.1, r * 0.75, r * 1.12], lidColor, [0.25, 0, side * 0.12]);
      }
    }
  }

  /** Driving goggles on the forehead; the strap has the team colour. @param {number[]} c centre of the skull @param {number[]} r half axes of the strap @param {number} tilt */
  goggles(c, r, tilt) {
    const strap = new TorusGeometry(1, 0.075, this.fine ? 4 : 3, this.fine ? 24 : 10);
    this.add(strap, FINISH.accent, place(c, [Math.PI / 2 + tilt, 0, 0], [r[0], r[1], 0.34]));
    const front = [c[1] + Math.sin(tilt) * r[1], c[2] - Math.cos(tilt) * r[1]];
    for (const x of [-0.062, 0.062]) {
      this.ball([x, front[0], front[1]], [0.06, 0.05, 0.035], FINISH.carbon, [-tilt, 0, 0]);
      this.ball([x, front[0], front[1] - 0.012], [0.048, 0.038, 0.035], LENS, [-tilt, 0, 0]);
    }
  }

  build() {
    this.rigid();
    const geometry = super.build();
    geometry.setAttribute('aLoose', new Float32BufferAttribute(this.loose, 2));
    return geometry;
  }
}

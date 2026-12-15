// @ts-check
// Procedural modelling kit: lofts with auto-smoothed creases, revolves, tubes, wings, plates.
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  Shape,
  TubeGeometry,
  Vector3,
} from 'three';

/** @typedef {import('./palette.js').Finish} Finish */
/** @typedef {number[]} Ring flattened xyz points */
/** @typedef {(ring:number, point:number, center:{x:number,y:number,z:number}) => Finish} Painter */

const CREASE_COS = Math.cos((38 * Math.PI) / 180);
const color = new Color();

/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {number[]} a @param {number[]} b */
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** @param {number[]} a @param {number[]} b */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** @param {number[]} v */
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
};
/** @param {Ring} ring @param {number} j */
const at = (ring, j) => [ring[3 * j], ring[3 * j + 1], ring[3 * j + 2]];

/** Accumulates painted geometry; one builder = one draw call. */
export class MeshBuilder {
  constructor() {
    /** @type {number[]} */ this.positions = [];
    /** @type {number[]} */ this.normals = [];
    /** @type {number[]} */ this.colors = [];
    /** Roughness, metalness, glow kind, paint slot. @type {number[]} */ this.surface = [];
    /** @type {number[]} */ this.indices = [];
  }

  /** @param {number[]} p @param {number[]} n @param {Finish} f @returns {number} vertex index */
  vertex(p, n, f) {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    color.setHex(f.color);
    this.colors.push(color.r, color.g, color.b);
    this.surface.push(f.rough, f.metal, f.glow, f.slot);
    return this.positions.length / 3 - 1;
  }

  /**
   * Skins rings of equal point count. Normals are smoothed per corner across faces that meet at
   * less than the crease angle, so one loft can hold both soft panels and sharp edges.
   * @param {Ring[]} rings @param {Finish | Painter} finish
   * @param {{loop?: boolean, closed?: boolean, caps?: boolean, flip?: boolean}} [options]
   *   loop = last ring joins the first; closed = last point joins the first
   */
  loft(rings, finish, { loop = false, closed = true, caps = !loop && closed, flip = false } = {}) {
    const n = rings.length;
    const m = rings[0].length / 3;
    const rows = loop ? n : n - 1;
    const cols = closed ? m : m - 1;
    const paint = typeof finish === 'function' ? finish : () => finish;
    const faces = this.faceNormals(rings, rows, cols);
    const inward = (loop || closed) && faces.volume < 0; // open sheets keep their own side
    const sign = (inward ? -1 : 1) * (flip ? -1 : 1);
    /** Averages the neighbouring faces that continue smoothly from (i, j). @param {number} i @param {number} j @param {number} di @param {number} dj */
    const corner = (i, j, di, dj) => {
      const own = faces.normals[i * cols + j];
      const sum = [0, 0, 0];
      for (const a of [0, di]) {
        for (const b of [0, dj]) {
          const r = loop ? (i + a + rows) % rows : i + a;
          const c = closed ? (j + b + cols) % cols : j + b;
          if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
          const other = faces.normals[r * cols + c];
          if (dot(own, other) >= CREASE_COS) for (let k = 0; k < 3; k++) sum[k] += other[k];
        }
      }
      const v = unit(sum);
      return [v[0] * sign, v[1] * sign, v[2] * sign];
    };
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        if (dot(faces.normals[i * cols + j], faces.normals[i * cols + j]) === 0) continue;
        const [a, b] = [rings[i], rings[(i + 1) % n]];
        const k = (j + 1) % m;
        const quad = [at(a, j), at(b, j), at(b, k), at(a, k)];
        const center = {
          x: (quad[0][0] + quad[2][0]) / 2,
          y: (quad[0][1] + quad[2][1]) / 2,
          z: (quad[0][2] + quad[2][2]) / 2,
        };
        const f = paint(i, j, center);
        const v = this.vertex(quad[0], corner(i, j, -1, -1), f);
        this.vertex(quad[1], corner(i, j, 1, -1), f);
        this.vertex(quad[2], corner(i, j, 1, 1), f);
        this.vertex(quad[3], corner(i, j, -1, 1), f);
        if (sign > 0) this.indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
        else this.indices.push(v, v + 2, v + 1, v, v + 3, v + 2);
      }
    }
    if (!caps) return;
    this.cap(rings[0], paint(0, 0, { x: 0, y: 0, z: rings[0][2] }), sign);
    const last = rings[n - 1];
    this.cap(last, paint(rows - 1, 0, { x: 0, y: 0, z: last[2] }), -sign);
  }

  /** @param {Ring[]} rings @param {number} rows @param {number} cols */
  faceNormals(rings, rows, cols) {
    const n = rings.length;
    const m = rings[0].length / 3;
    const mean = [0, 0, 0];
    for (const ring of rings)
      for (let i = 0; i < ring.length; i++) mean[i % 3] += ring[i] / (n * m);
    const normals = [];
    let volume = 0;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const [a, b] = [rings[i], rings[(i + 1) % n]];
        const k = (j + 1) % m;
        const p = at(a, j);
        const area = cross(sub(at(b, k), p), sub(at(a, k), at(b, j)));
        volume += dot(sub(p, mean), area);
        normals.push(unit(area));
      }
    }
    return { normals, volume };
  }

  /** Flat fan over a ring. @param {Ring} ring @param {Finish} f @param {number} sign winding */
  cap(ring, f, sign) {
    const m = ring.length / 3;
    const c = [0, 0, 0];
    for (let i = 0; i < ring.length; i++) c[i % 3] += ring[i] / m;
    const area = [0, 0, 0];
    for (let j = 0; j < m; j++) {
      const t = cross(sub(at(ring, j), c), sub(at(ring, (j + 1) % m), c));
      for (let k = 0; k < 3; k++) area[k] += t[k] * sign;
    }
    const normal = unit(area);
    if (dot(normal, normal) === 0) return;
    const v = this.vertex(c, normal, f);
    for (let j = 0; j < m; j++) this.vertex(at(ring, j), normal, f);
    for (let j = 0; j < m; j++) {
      const [a, b] = [v + 1 + j, v + 1 + ((j + 1) % m)];
      if (sign > 0) this.indices.push(v, a, b);
      else this.indices.push(v, b, a);
    }
  }

  /** Revolves an [x, radius] profile around the X axis. @param {number[][]} profile @param {number} segments @param {Finish | Painter} finish @param {{closed?: boolean, flip?: boolean}} [options] */
  revolve(profile, segments, finish, { closed = true, flip = false } = {}) {
    const rings = Array.from({ length: segments }, (_, i) => {
      const a = (i / segments) * Math.PI * 2;
      return profile.flatMap(([x, r]) => [x, r * Math.cos(a), r * Math.sin(a)]);
    });
    this.loft(rings, finish, { loop: true, closed, caps: false, flip });
  }

  /** Adds any three geometry with one finish. @param {any} geometry @param {Finish} f @param {any} [matrix] */
  add(geometry, f, matrix) {
    if (matrix) geometry.applyMatrix4(matrix);
    const { position, normal } = geometry.attributes;
    const base = this.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      this.vertex(
        [position.getX(i), position.getY(i), position.getZ(i)],
        [normal.getX(i), normal.getY(i), normal.getZ(i)],
        f
      );
    }
    const { index } = geometry;
    for (let i = 0; i < (index ? index.count : position.count); i++) {
      this.indices.push(base + (index ? index.getX(i) : i));
    }
    geometry.dispose();
  }

  /** Round rod through points. @param {number[][]} points @param {number} radius @param {number} steps @param {number} sides @param {Finish} f @param {boolean} [closed] */
  tube(points, radius, steps, sides, f, closed = false) {
    const curve = new CatmullRomCurve3(
      points.map((p) => new Vector3(p[0], p[1], p[2])),
      closed
    );
    this.add(new TubeGeometry(curve, steps, radius, sides, closed), f);
  }

  /** Plate cut from a [z, y] outline, `thickness` along X, centred on `x`. @param {number[][]} outline @param {number} x @param {number} thickness @param {Finish} f @param {number} [bevel] */
  plate(outline, x, thickness, f, bevel = 0.003) {
    const shape = new Shape();
    outline.forEach(([z, y], i) => (i ? shape.lineTo(-z, y) : shape.moveTo(-z, y)));
    const geometry = new ExtrudeGeometry(shape, {
      depth: thickness - 2 * bevel,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      curveSegments: 4,
    });
    const turn = new Matrix4().makeRotationY(Math.PI / 2);
    this.add(geometry, f, turn.setPosition(x - thickness / 2 + bevel, 0, 0));
  }

  /** Runs `model` and adds its mirror image across X = 0. @param {() => void} model */
  mirrored(model) {
    const firstVertex = this.positions.length / 3;
    const firstIndex = this.indices.length;
    model();
    const offset = this.positions.length / 3 - firstVertex;
    const copy = (/** @type {number[]} */ data, /** @type {number} */ size, flipX = false) => {
      const end = data.length;
      for (let i = firstVertex * size; i < end; i++) {
        data.push(flipX && i % size === 0 ? -data[i] : data[i]);
      }
    };
    copy(this.positions, 3, true);
    copy(this.normals, 3, true);
    copy(this.colors, 3);
    copy(this.surface, 4);
    const end = this.indices.length;
    for (let i = firstIndex; i < end; i += 3) {
      const [a, b, c] = this.indices.slice(i, i + 3);
      this.indices.push(a + offset, c + offset, b + offset);
    }
  }

  get triangles() {
    return this.indices.length / 3;
  }

  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('aColor', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSurface', new Float32BufferAttribute(this.surface, 4));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

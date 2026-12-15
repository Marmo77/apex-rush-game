// @ts-check
// Shape of the island around the track: height field, terrain mesh, height map for the water.
// Visual only: inside the boundary the simulation uses the track surface, never this field.
import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Mesh, RedFormat } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { createTrackSample } from '../../sim/track/query.js';

/** @typedef {import('../../sim/track/spec-compiler.js').Track} Track */

const CELL = 6; // m
const MARGIN = 130; // m of terrain and sea floor around the track
const SUNK = 0.55; // m, terrain under the track ribbon stays hidden
const SEA_FLOOR = -7;
const POND = { radius: 46, depth: 6 };

/** @param {number} x @param {number} z integer lattice point */
function lattice(x, z) {
  const h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  const m = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((m ^ (m >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0..1. @param {number} x @param {number} z */
export function noise(x, z) {
  const [ix, iz] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smoothstep(0, 1, x - ix), smoothstep(0, 1, z - iz)];
  return lerp(
    lerp(lattice(ix, iz), lattice(ix + 1, iz), u),
    lerp(lattice(ix, iz + 1), lattice(ix + 1, iz + 1), u),
    v
  );
}

/** @param {import('../../sim/track/closure.js').Segment[]} segments @param {number} s */
export function segmentAt(segments, s) {
  let k = segments.length - 1;
  while (k > 0 && segments[k].s0 > s) k--;
  return segments[k];
}

export class Island {
  /** @param {Track} track @param {number} waterLevel */
  constructor(track, waterLevel) {
    this.track = track;
    this.waterLevel = waterLevel;
    this.sample = createTrackSample();
    const { x, z } = track.samples;
    this.x0 = Math.min(...x) - MARGIN;
    this.z0 = Math.min(...z) - MARGIN;
    this.cols = Math.ceil((Math.max(...x) + MARGIN - this.x0) / CELL) + 1;
    this.rows = Math.ceil((Math.max(...z) + MARGIN - this.z0) / CELL) + 1;
    this.pond = this.findPond();
    this.heights = new Float32Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        this.heights[j * this.cols + i] = this.shape(this.x0 + i * CELL, this.z0 + j * CELL);
      }
    }
  }

  /** Distance from the centreline, boundary distance and side of the nearest cross-section. @param {number} x @param {number} z */
  locate(x, z) {
    const p = this.track.query(x, z, 0, -1, this.sample);
    return { distance: Math.abs(p.lateral), wall: p.wallLat, inside: p.lateral < 0, s: p.s, p };
  }

  /** Infield point furthest from the road. */
  findPond() {
    let best = { x: 0, z: 0, distance: 0 };
    const [w, d] = [(this.cols - 1) * CELL, (this.rows - 1) * CELL];
    for (let x = this.x0; x < this.x0 + w; x += 12) {
      for (let z = this.z0; z < this.z0 + d; z += 12) {
        const { inside, distance } = this.locate(x, z);
        if (inside && distance > best.distance) best = { x, z, distance };
      }
    }
    return { x: best.x, z: best.z };
  }

  /** Land width beyond the boundary: narrow at beaches and in the bay. @param {number} s @param {number} x @param {number} z */
  landWidth(s, x, z) {
    const { segments } = this.track;
    const g = segmentAt(segments, s);
    const wobble = noise(x / 45, z / 45);
    if (g.id === 'pond_left') return 3 + 6 * wobble;
    if (g.id === 'beach_run' || g.id === 'lighthouse') return 6 + 12 * wobble;
    return 24 + 34 * wobble;
  }

  /** @param {number} x @param {number} z */
  shape(x, z) {
    const { distance, wall, inside, s, p } = this.locate(x, z);
    if (distance <= wall) return p.y - SUNK;
    const edge = this.track.sampleAt(s, this.sample, (inside ? -1 : 1) * wall).y;
    const beyond = distance - wall;
    const hills = (noise(x / 55, z / 55) - 0.35) * 9 + (noise(x / 17, z / 17) - 0.5) * 1.6;
    let y = edge + hills * smoothstep(2, 45, beyond);
    if (inside) {
      const r = Math.hypot(x - this.pond.x, z - this.pond.z) / POND.radius;
      const shore = r + (noise(x / 14, z / 14) - 0.5) * 0.25;
      return lerp(this.waterLevel - POND.depth / 2, y, smoothstep(0.75, 1.5, shore));
    }
    y = Math.max(y, 0.2);
    const land = this.landWidth(s, x, z);
    const drop = smoothstep(land, land + 20, beyond);
    return lerp(y, SEA_FLOOR, drop);
  }

  /** Bilinear height of the terrain mesh; the track surface inside the boundary. @param {number} x @param {number} z */
  height(x, z) {
    const { distance, wall, p } = this.locate(x, z);
    if (distance <= wall) return p.y;
    const fx = clamp((x - this.x0) / CELL, 0, this.cols - 1.001);
    const fz = clamp((z - this.z0) / CELL, 0, this.rows - 1.001);
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const at = (/** @type {number} */ a, /** @type {number} */ b) =>
      this.heights[(j + b) * this.cols + i + a];
    return lerp(lerp(at(0, 0), at(1, 0), fx - i), lerp(at(0, 1), at(1, 1), fx - i), fz - j);
  }

  /** @param {any} material ground material */
  createTerrain(material) {
    const { cols, rows, heights } = this;
    const position = new Float32Array(cols * rows * 3);
    const band = new Float32Array(cols * rows * 4);
    const mix = new Float32Array(cols * rows * 4);
    for (let k = 0; k < cols * rows; k++) {
      position.set(
        [this.x0 + (k % cols) * CELL, heights[k], this.z0 + Math.floor(k / cols) * CELL],
        3 * k
      );
      band.set([99, 99, 99, 0], 4 * k);
    }
    /** @type {number[]} */
    const index = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = j * cols + i;
        const corners = [a, a + 1, a + cols, a + cols + 1];
        if (corners.every((c) => heights[c] <= SEA_FLOOR + 0.01)) continue;
        index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aBand', new BufferAttribute(band, 4));
    geometry.setAttribute('aMix', new BufferAttribute(mix, 4));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** Terrain height as a texture: 0 = sea floor, 1 = 3 m above the water. */
  createDepthMap() {
    const top = this.waterLevel + 3;
    const data = Uint8Array.from(
      this.heights,
      (y) => clamp((y - SEA_FLOOR) / (top - SEA_FLOOR), 0, 1) * 255
    );
    const texture = new DataTexture(data, this.cols, this.rows, RedFormat);
    texture.unpackAlignment = 1;
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    const size = [(this.cols - 1) * CELL, (this.rows - 1) * CELL];
    return { texture, origin: [this.x0, this.z0], size, floor: SEA_FLOOR, top };
  }
}

// @ts-check
// Places static props and packs them into instanced meshes per map cell, so that the GPU culls
// whole cells outside the view and outside the sun's shadow box.
import { Color, Group, InstancedMesh, Object3D } from 'three';
import { Rng } from '../../core/rng.js';
import { createTrackSample } from '../../sim/track/query.js';
import { segmentAt } from './island.js';
import * as farm from '../models/props-farm.js';
import * as nature from '../models/props-nature.js';

/** @typedef {import('./island.js').Island} Island */
/** @typedef {import('../../sim/track/spec-compiler.js').Track} Track */

const CELL = 90; // m
const FAR = 115; // m from the cell centre, simpler models beyond
const PANEL = 3; // m of fence or hedge per instance
const SEED = 20261214;

/** Segments whose left (sea) side has a hedge instead of a fence. */
const HEDGED = ['barn_turn', 'orchard_left', 'orchard_right', 'mill_curve', 'home_turn'];

/** @type {Record<string, {build: (low: boolean) => any, far?: boolean, shadow?: boolean}>} */
const MODELS = {
  tree: { build: nature.buildTree, far: true, shadow: true },
  apple: { build: (low) => nature.buildTree(low, 0xd8342a), far: true, shadow: true },
  poplar: { build: nature.buildPoplar, far: true, shadow: true },
  hedge: { build: nature.buildHedge, far: true, shadow: true },
  corn: { build: nature.buildCorn, far: true },
  sunflower: { build: nature.buildSunflower, far: true },
  cloud: { build: nature.buildCloud },
  fence: { build: farm.buildFence, shadow: true },
  barn: { build: farm.buildBarn, shadow: true },
  silo: { build: farm.buildSilo, shadow: true },
  house: { build: farm.buildHouse, shadow: true },
  windmill: { build: farm.buildWindmill, shadow: true },
  lighthouse: { build: farm.buildLighthouse, shadow: true },
  bale: { build: farm.buildBale, shadow: true },
  boat: { build: farm.buildBoat },
};

export class Scatter {
  /** @param {Track} track @param {Island} island */
  constructor(track, island) {
    this.track = track;
    this.island = island;
    this.rng = new Rng(SEED);
    this.sample = createTrackSample();
    this.dummy = new Object3D();
    /** @type {Map<string, {matrix:any, tint:any}[]>} */
    this.items = new Map();
    /** Cells with two levels of detail. @type {{mesh:any, near:any, far:any}[]} */
    this.detailed = [];
    /** Keep-out circles of buildings and fields. @type {{x:number, z:number, r:number}[]} */
    this.reserved = [{ ...island.pond, r: 64 }];
    this.placeLandmarks();
    this.placeFields();
    this.placeBoundary();
    this.placeTrees();
    this.placeSkyAndSea();
  }

  /** @param {string} kind @param {number} x @param {number} y @param {number} z @param {number} yaw @param {number} [scale] @param {number} [shade] brightness variation */
  put(kind, x, y, z, yaw, scale = 1, shade = 0) {
    const { dummy } = this;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    const tint = new Color().setScalar(1 + shade);
    const list = this.items.get(kind) ?? [];
    list.push({ matrix: dummy.matrix.clone(), tint });
    this.items.set(kind, list);
  }

  /** Spot beside a segment: `beyond` metres outside the boundary, + = left side. @param {string} id @param {number} t @param {number} beyond */
  beside(id, t, beyond) {
    const g = this.track.segments.find((item) => item.id === id);
    if (!g) throw new Error(`Unknown segment '${id}'`);
    const side = Math.sign(beyond);
    const p = this.track.sampleAt(g.s0 + g.length * t, this.sample, side);
    const lateral = side * p.wallLat + beyond;
    this.track.sampleAt(g.s0 + g.length * t, p, lateral);
    const [x, z] = [p.x, p.z];
    this.track.sampleAt(g.s0 + g.length * t, p, 0);
    return { x, z, y: this.island.height(x, z), yaw: Math.atan2(p.x - x, p.z - z) };
  }

  /** @param {string} kind @param {string} id @param {number} t @param {number} beyond @param {number} clear keep-out radius @param {number} [turn] */
  landmark(kind, id, t, beyond, clear, turn = 0) {
    const p = this.beside(id, t, beyond);
    this.reserved.push({ x: p.x, z: p.z, r: clear });
    this.put(kind, p.x, p.y, p.z, p.yaw + turn);
    return p;
  }

  placeLandmarks() {
    this.landmark('barn', 'barn_turn', 0.35, 17, 16, 0.35);
    this.landmark('silo', 'barn_turn', 0.62, 13, 6);
    this.landmark('silo', 'barn_turn', 0.7, 15, 6);
    this.landmark('house', 'village_straight', 0.2, 13, 9);
    this.landmark('house', 'village_straight', 0.5, 15, 9, 0.2);
    this.landmark('house', 'village_straight', 0.72, 12, 9, -0.15);
    this.landmark('house', 'home_turn', 0.5, 14, 9);
    this.landmark('lighthouse', 'lighthouse', 0.5, 7, 9);
    this.windmill = this.landmark('windmill', 'mill_curve', 0.5, -16, 11);
    for (let i = 0; i < 9; i++) {
      const p = this.beside('hill_drop', 0.15 + i * 0.09, i % 2 ? 7 : 12);
      this.put('bale', p.x, p.y, p.z, i * 1.3, 1.5);
      this.reserved.push({ x: p.x, z: p.z, r: 3 });
    }
  }

  /** Regular rows beside a segment. @param {string} kind @param {string} id @param {number[]} along from, to @param {number[]} across from, to (beyond the boundary) @param {number[]} gap along, across @param {number[]} size min, max scale */
  field(kind, id, along, across, gap, size) {
    const g = this.track.segments.find((item) => item.id === id);
    if (!g) return;
    const side = Math.sign(across[0]);
    for (let d = along[0] * g.length; d <= along[1] * g.length; d += gap[0]) {
      for (let a = Math.abs(across[0]); a <= Math.abs(across[1]); a += gap[1]) {
        const p = this.beside(id, d / g.length, side * a);
        if (p.y < this.island.waterLevel + 2 || !this.free(p.x, p.z, 1)) continue;
        const j = this.rng.range(-0.25, 0.25);
        this.put(
          kind,
          p.x + j,
          p.y,
          p.z - j,
          this.rng.range(0, 6.28),
          this.rng.range(size[0], size[1]),
          this.rng.range(-0.12, 0.12)
        );
      }
    }
  }

  placeFields() {
    this.field('apple', 'orchard_run', [0.1, 0.95], [8, 32], [10, 9], [0.8, 1]);
    this.field('corn', 'orchard_run', [0.15, 0.85], [-4, -20], [2.2, 2.1], [1, 1.35]);
    this.field('sunflower', 'mill_climb', [0.1, 0.8], [4, 14], [2, 2], [0.95, 1.3]);
    for (const [id, across] of /** @type {[string, number][]} */ ([
      ['orchard_run', -12],
      ['mill_climb', 9],
      ['orchard_run', 20],
    ])) {
      for (let t = 0.1; t < 1; t += 0.12) {
        const p = this.beside(id, t, across);
        this.reserved.push({ x: p.x, z: p.z, r: 14 });
      }
    }
  }

  /** Fence or hedge panels that follow the boundary on both sides. */
  placeBoundary() {
    const { track, sample, dummy } = this;
    const steps = Math.round(track.length / PANEL);
    for (const side of [1, -1]) {
      /** @param {number} i */
      const at = (i) => {
        const s = (i * track.length) / steps;
        const { wallLat } = track.sampleAt(s, sample, side);
        track.sampleAt(s, sample, side * (wallLat + 0.35));
        return { x: sample.x, y: sample.y, z: sample.z, s };
      };
      for (let i = 0; i < steps; i++) {
        const [a, b] = [at(i), at(i + 1)];
        const g = segmentAt(track.segments, a.s);
        const kind = side > 0 && HEDGED.includes(g.id) ? 'hedge' : 'fence';
        dummy.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        dummy.scale.set(1, 1, Math.hypot(a.x - b.x, a.z - b.z) / PANEL);
        dummy.lookAt(b.x, b.y, b.z);
        dummy.updateMatrix();
        const list = this.items.get(kind) ?? [];
        list.push({
          matrix: dummy.matrix.clone(),
          tint: new Color().setScalar(1 + this.rng.range(-0.1, 0.08)),
        });
        this.items.set(kind, list);
      }
    }
  }

  /** @param {number} x @param {number} z @param {number} r */
  free(x, z, r) {
    return this.reserved.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + r);
  }

  /** Groves from low-frequency noise: clumps of trees with meadows in between. */
  placeTrees() {
    const { island, rng } = this;
    const [w, d] = [(island.cols - 1) * 6, (island.rows - 1) * 6];
    for (let z = 0; z < d; z += 8) {
      for (let x = 0; x < w; x += 8) {
        const [px, pz] = [island.x0 + x + rng.range(-3, 3), island.z0 + z + rng.range(-3, 3)];
        const pick = rng.next();
        const grove =
          Math.sin(px * 0.021 + 1.3) * Math.cos(pz * 0.026 - 0.4) +
          Math.sin((px + pz) * 0.043) * 0.5;
        if (pick > 0.16 + 0.36 * grove || !this.free(px, pz, 3)) continue;
        const { distance, wall } = island.locate(px, pz);
        const y = island.height(px, pz);
        if (distance < wall + 4 || y < island.waterLevel + 2.6) continue;
        const kind = rng.next() < 0.2 ? 'poplar' : 'tree';
        this.put(
          kind,
          px,
          y - 0.1,
          pz,
          rng.range(0, 6.28),
          rng.range(0.75, 1.35),
          rng.range(-0.16, 0.16)
        );
      }
    }
  }

  placeSkyAndSea() {
    const { island, rng } = this;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const r = rng.range(620, 1050);
      const at = [
        island.pond.x + Math.cos(a) * r,
        rng.range(150, 290),
        island.pond.z + Math.sin(a) * r,
      ];
      this.put('cloud', at[0], at[1], at[2], rng.range(0, 6.28), rng.range(3, 6.5));
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 0.93;
      const r = 460 + (i % 3) * 70;
      this.put(
        'boat',
        island.pond.x + Math.cos(a) * r,
        island.waterLevel,
        island.pond.z + Math.sin(a) * r,
        a * 2,
        1.6
      );
    }
    this.put('boat', island.pond.x, island.waterLevel, island.pond.z, 0.8, 0.8);
  }

  /** @param {any} material */
  build(material) {
    const group = new Group();
    for (const [kind, items] of this.items) {
      const model = MODELS[kind];
      const geometry = model.build(false);
      const far = model.far ? model.build(true) : null;
      /** @type {Map<string, typeof items>} */
      const cells = new Map();
      for (const item of items) {
        const e = item.matrix.elements;
        const key =
          kind === 'cloud' ? 'sky' : `${Math.floor(e[12] / CELL)},${Math.floor(e[14] / CELL)}`;
        const cell = cells.get(key) ?? [];
        cell.push(item);
        cells.set(key, cell);
      }
      for (const cell of cells.values()) {
        const mesh = new InstancedMesh(geometry, material, cell.length);
        cell.forEach((item, i) => {
          mesh.setMatrixAt(i, item.matrix);
          mesh.setColorAt(i, item.tint);
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = model.shadow === true;
        mesh.receiveShadow = kind !== 'cloud';
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        if (far) this.detailed.push({ mesh, near: geometry, far });
      }
    }
    return group;
  }

  /** @hot @param {{x:number, z:number}} eye */
  updateDetail(eye) {
    for (let i = 0; i < this.detailed.length; i++) {
      const { mesh, near, far } = this.detailed[i];
      const { center } = mesh.boundingSphere;
      const dx = center.x - eye.x;
      const dz = center.z - eye.z;
      mesh.geometry = dx * dx + dz * dz > FAR * FAR ? far : near;
    }
  }
}

/** @param {Track} track @param {Island} island @param {any} material */
export function createScatter(track, island, material) {
  const scatter = new Scatter(track, island);
  return { group: scatter.build(material), windmill: scatter.windmill, scatter };
}

// @ts-check
// Decides which particles a race produces. Reads the snapshot and its events only.
import { Color } from 'three';
import { EventType, RaceState, Surface } from '../../core/enums.js';
import { Particles, Shape } from './particles.js';

/** @typedef {import('../../sim/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../../sim/snapshot.js').KartView} KartView */

const RANGE = 70; // m from the camera
const EXHAUST = 1.75; // m behind the kart centre
const REAR = 1.1;

const rgb = (/** @type {number} */ hex) => new Color(hex).toArray();
const MUD = rgb(0x4a2d17);
const DUST = rgb(0xc9a274);
const SAND = rgb(0xead0a0);
const GRASS = rgb(0x6f9e35);
const WHITE = rgb(0xffffff);
const FEATHER = rgb(0xfff6e6);
const PUMPKIN = rgb(0xff8a1f);
const GOLD = rgb(0xffd23a);
const VOLT = rgb(0xd7ff2e);
const ALIEN = rgb(0x7dffb0);
const WOOD = rgb(0x9a6a3c);
const TIERS = [WHITE, rgb(0x27d3ff), rgb(0xffb020), rgb(0xff3df0)];
const PARTY = [0xff4560, 0x27d3ff, 0xffd23a, 0xd7ff2e, 0xb66bff, 0xff8a1f].map(rgb);

/** What each animal leaves behind on nitro: shape, colour, size, gravity (data/drivers.json order). */
const GAGS = [
  { shape: Shape.DROP, color: rgb(0xffffff), size: 0.16, gravity: 9 }, // milk
  { shape: Shape.HEART, color: rgb(0xff7fa5), size: 0.24, gravity: -1 },
  { shape: Shape.CLOD, color: MUD, size: 0.2, gravity: 11 },
  { shape: Shape.FEATHER, color: FEATHER, size: 0.34, gravity: 0.5 },
  { shape: Shape.PAPER, color: rgb(0xdadfe6), size: 0.16, gravity: 2 }, // chewed tin
  { shape: Shape.BUBBLE, color: rgb(0xa8e8ff), size: 0.3, gravity: -0.7 },
  { shape: Shape.DROP, color: rgb(0xb9e07a), size: 0.18, gravity: 9 }, // spit
  { shape: Shape.PAPER, color: rgb(0xe6bb4a), size: 0.2, gravity: 1.5 }, // hay
];

export class FxDirector {
  constructor() {
    this.particles = new Particles();
    this.mesh = this.particles.mesh;
    /** Fractions of particles owed per kart and emitter: ground, sparks, gag. */
    this.owed = new Float32Array(8 * 3);
    this.party = 0;
    this.dt = 0;
  }

  /** Whole particles due now at `rate` per second. @hot @param {number} slot @param {number} rate */
  due(slot, rate) {
    this.owed[slot] += rate * this.dt;
    const n = Math.floor(this.owed[slot]);
    this.owed[slot] -= n;
    return n;
  }

  /** @hot @param {Snapshot} snapshot @param {number} dt @param {any} camera @param {number[]} drivers @param {number} light */
  update(snapshot, dt, camera, drivers, light) {
    this.dt = dt;
    if (dt > 0) {
      for (let i = 0; i < snapshot.karts.length; i++) {
        const k = snapshot.karts[i];
        const dx = k.x - camera.position.x;
        const dz = k.z - camera.position.z;
        if (dx * dx + dz * dz > RANGE * RANGE) continue;
        const yaw = Math.atan2(
          2 * (k.qx * k.qz + k.qw * k.qy),
          1 - 2 * (k.qx * k.qx + k.qy * k.qy)
        );
        this.ground(k, i, Math.sin(yaw), Math.cos(yaw));
        this.trail(k, i, Math.sin(yaw), Math.cos(yaw), drivers[i]);
      }
      this.celebrate(snapshot, camera);
    }
    for (let i = 0; i < snapshot.events.count; i++) {
      const e = snapshot.events.at(i);
      if (e.kart >= 0) this.react(e, snapshot.karts[e.kart], drivers[e.kart]);
    }
    this.particles.update(dt, light);
  }

  /** Dust, mud, sand or grass from the rear wheels; `sin`, `cos` point to the back of the kart. @hot @param {KartView} k @param {number} i @param {number} sin @param {number} cos */
  ground(k, i, sin, cos) {
    if (k.airborne || k.speed < 4) return;
    const p = this.particles;
    const wet = k.surface === Surface.MUD;
    const share = Math.min(1, k.speed / 35);
    const n = this.due(3 * i, (wet ? 85 : 26) * share * (k.drifting ? 2 : 1));
    const color = k.surface === Surface.GRASS ? GRASS : k.surface === Surface.SAND ? SAND : DUST;
    for (let j = 0; j < n; j++) {
      const side = p.rng.next() < 0.5 ? -0.8 : 0.8;
      const x = k.x + sin * REAR + cos * side;
      const z = k.z + cos * REAR - sin * side;
      const back = k.speed * (wet ? 0.28 : 0.12);
      if (wet || (color === GRASS && j % 2 === 0)) {
        p.gravity = 13;
        p.spin = 6;
        p.emit(
          Shape.CLOD,
          wet ? MUD : GRASS,
          x,
          k.y - 0.15,
          z,
          sin * back + p.jitter(2),
          2.5 + p.rng.next() * 4,
          cos * back + p.jitter(2),
          0.8,
          0.14,
          0.09
        );
      } else {
        p.gravity = -0.5;
        p.spin = 1;
        p.emit(
          Shape.SMOKE,
          color,
          x,
          k.y - 0.1,
          z,
          sin * back + p.jitter(0.8),
          0.7,
          cos * back + p.jitter(0.8),
          0.85,
          0.5,
          2.1
        );
      }
    }
  }

  /** Drift sparks, nitro gag, tow lines. @hot @param {KartView} k @param {number} i @param {number} sin @param {number} cos @param {number} driver */
  trail(k, i, sin, cos, driver) {
    const p = this.particles;
    if (k.drifting && k.driftTier > 0) {
      p.gravity = 9;
      const side = -k.driftDir * 0.85;
      for (let j = this.due(3 * i + 1, 55); j > 0; j--) {
        p.emit(
          Shape.STREAK,
          TIERS[k.driftTier],
          k.x + sin * REAR + cos * side,
          k.y - 0.18,
          k.z + cos * REAR - sin * side,
          sin * 7 + p.jitter(2.5),
          1 + p.rng.next() * 3,
          cos * 7 + p.jitter(2.5),
          0.35,
          0.06,
          0.03
        );
      }
    }
    if (k.boosting) {
      const gag = GAGS[driver];
      p.gravity = gag.gravity;
      p.spin = 5;
      for (let j = this.due(3 * i + 2, 42); j > 0; j--) {
        p.emit(
          gag.shape,
          gag.color,
          k.x + sin * EXHAUST + p.jitter(0.25),
          k.y + 0.25,
          k.z + cos * EXHAUST + p.jitter(0.25),
          sin * 6 + p.jitter(2),
          1.6 + p.rng.next() * 2.4,
          cos * 6 + p.jitter(2),
          1.1,
          gag.size,
          gag.size * 1.15
        );
      }
    } else if (k.tow > 0.5) {
      p.gravity = 0;
      for (let j = this.due(3 * i + 2, 26); j > 0; j--) {
        const side = p.jitter(1.3);
        p.emit(
          Shape.STREAK,
          WHITE,
          k.x - sin * 2.5 + cos * side,
          k.y + p.rng.next() * 1.1,
          k.z - cos * 2.5 - sin * side,
          sin * 14,
          0,
          cos * 14,
          0.3,
          0.05,
          0.02
        );
      }
    }
  }

  /** @hot @param {{type:number, a:number, b:number}} e @param {KartView} k @param {number} driver */
  react(e, k, driver) {
    const p = this.particles;
    const { x, y, z } = k;
    p.gravity = 9;
    p.spin = 8;
    if (e.type === EventType.PICKUP || e.type === EventType.GOLD) {
      const gold = e.type === EventType.GOLD;
      p.burst(gold ? 12 : 16, Shape.STAR, gold ? GOLD : PUMPKIN, x, y + 0.5, z, 5, 0.6, 0.3);
      if (!gold) p.burst(8, Shape.CLOD, PUMPKIN, x, y + 0.4, z, 4, 0.7, 0.16);
    } else if (e.type === EventType.GATE) {
      p.gravity = 0;
      p.emit(Shape.RING, VOLT, x, y, z, 0, 0.5, 0, 0.45, 2, 9);
      p.burst(12, Shape.STREAK, VOLT, x, y + 0.3, z, 8, 0.35, 0.07);
    } else if (e.type === EventType.CHICKEN) {
      p.gravity = 0.6;
      p.burst(16, Shape.FEATHER, FEATHER, x, y + 0.7, z, 5, 1.7, 0.36);
    } else if (e.type === EventType.OBSTACLE_HIT) {
      const gag = GAGS[driver];
      p.burst(10, Shape.SMOKE, DUST, x, y + 0.2, z, 4, 0.9, 1.4);
      p.gravity = gag.gravity;
      p.burst(22, gag.shape, gag.color, x, y + 0.7, z, 6, 1.3, gag.size * 1.3);
    } else this.reactMinor(e, k);
  }

  /** @hot @param {{type:number, a:number, b:number}} e @param {KartView} k */
  reactMinor(e, k) {
    const p = this.particles;
    const { x, y, z } = k;
    if (e.type === EventType.BEAM) {
      p.gravity = -3;
      p.burst(26, Shape.STAR, ALIEN, x, y + 0.6, z, 4, 1.1, 0.32);
    } else if (e.type === EventType.BUMP) {
      p.burst(7, Shape.STREAK, TIERS[2], x, y + 0.2, z, 6, 0.3, 0.06);
    } else if (e.type === EventType.WALL_HIT) {
      p.burst(8, Shape.PAPER, WOOD, x, y + 0.4, z, 5, 0.8, 0.2);
    } else if (e.type === EventType.LAND && e.a > 3) {
      p.gravity = 0;
      p.emit(Shape.RING, DUST, x, y - 0.1, z, 0, 0, 0, 0.5, 1.5, 6);
    }
  }

  /** Confetti around the player after the finish. @hot @param {Snapshot} snapshot @param {any} camera */
  celebrate(snapshot, camera) {
    const done =
      snapshot.raceState >= RaceState.FINISHED && snapshot.karts[snapshot.playerIdx].place <= 3;
    this.party = done ? this.party + this.dt : 0;
    if (!done || this.party > 7) return;
    const p = this.particles;
    const { x, y, z } = camera.position;
    p.gravity = 1.6;
    p.spin = 7;
    for (let j = 0; j < 3; j++) {
      const color = PARTY[Math.floor(p.rng.next() * PARTY.length)];
      p.emit(
        Shape.PAPER,
        color,
        x + p.jitter(11),
        y + 4 + p.jitter(1.5),
        z + p.jitter(11),
        p.jitter(2),
        0.5,
        p.jitter(2),
        3.2,
        0.2,
        0.2
      );
    }
  }
}

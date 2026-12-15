// @ts-check
// Things on the road: boost gates, pickups that fill the nitro, obstacles (bales, crossing cows).
// Nothing here ends a run: a hit spins the kart, slows it and makes it a ghost for a while.
import { tuning } from '../../core/config.js';
import { BoostKind, EventType } from '../../core/enums.js';
import { clamp01, smoothstep } from '../../core/math.js';
import { startBoost } from '../kart/boost.js';

/** @typedef {import('../kart/kart-state.js').KartState} KartState */
/** @typedef {import('../../core/events.js').EventQueue} EventQueue */

const REACH = 12; // m along the track beyond which nothing can touch a kart

/**
 * Crossing animal: walks from 0 to 1, rests, walks back, rests. Pure function of race time.
 * @hot @param {number} t 0..1 share of the period
 */
export function crossing(t) {
  const walk = 0.3;
  const u = t - Math.floor(t);
  if (u < 0.5) return smoothstep(0, walk, u);
  return 1 - smoothstep(0.5, 0.5 + walk, u);
}

export class Course {
  /**
   * @param {import('../track/spec-compiler.js').Track} track
   * @param {EventQueue} events @param {number} kartCount
   */
  constructor(track, events, kartCount) {
    const { gates, pickups, obstacles } = track.markers;
    this.length = track.length;
    this.events = events;
    this.gates = gates;
    this.pickups = pickups;
    this.obstacles = obstacles;
    /** Seconds until a collected pickup returns; 0 = available. */
    this.pickupT = new Float32Array(pickups.length);
    /** Live lateral position and walking direction (-1, 0, 1) per obstacle. */
    this.obstacleLat = new Float32Array(obstacles.length);
    this.obstacleDir = new Int8Array(obstacles.length);
    /** Gate that a kart is passing, so one pass boosts once. */
    this.gateOf = new Int16Array(kartCount);
    this.reset();
  }

  reset() {
    this.pickupT.fill(0);
    this.gateOf.fill(-1);
    this.moveObstacles(0);
  }

  /** Where an obstacle is at any moment, also in the future. @hot @param {number} i @param {number} time */
  lateralAt(i, time) {
    const o = this.obstacles[i];
    if (o.period === 0) return o.lateral;
    return o.lateral + (o.to - o.lateral) * crossing(time / o.period + o.phase);
  }

  /** @hot @param {number} time seconds since GO */
  moveObstacles(time) {
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (o.period === 0) {
        this.obstacleLat[i] = o.lateral;
        continue;
      }
      const lateral = this.lateralAt(i, time);
      const change = lateral - this.obstacleLat[i];
      this.obstacleDir[i] = Math.abs(change) < 1e-5 ? 0 : Math.sign(change);
      this.obstacleLat[i] = lateral;
    }
  }

  /** Signed distance along the lap from `s` to the kart. @hot @param {KartState} k @param {number} s */
  ahead(k, s) {
    const d = k.track.s - s;
    return d - this.length * Math.round(d / this.length);
  }

  /** @hot @param {KartState[]} karts @param {number} time seconds since GO @param {number} dt */
  step(karts, time, dt) {
    this.moveObstacles(time);
    for (let i = 0; i < this.pickupT.length; i++) {
      this.pickupT[i] = Math.max(0, this.pickupT[i] - dt);
    }
    for (let i = 0; i < karts.length; i++) {
      const k = karts[i];
      k.slowT = Math.max(0, k.slowT - dt);
      k.hitT = Math.max(0, k.hitT - dt);
      if (k.respawnT > 0) continue;
      this.passGates(k, i);
      this.collect(k);
      this.hitObstacles(k);
    }
  }

  /** @hot @param {KartState} k @param {number} index */
  passGates(k, index) {
    const t = tuning.gates;
    let inside = -1;
    for (let g = 0; g < this.gates.length; g++) {
      const gate = this.gates[g];
      const d = this.ahead(k, gate.s);
      if (d >= 0 && d < t.depth && Math.abs(k.track.lateral - gate.lateral) < t.halfWidth)
        inside = g;
    }
    if (inside >= 0 && this.gateOf[index] !== inside) {
      startBoost(k, BoostKind.PAD, tuning.boost.padDuration, tuning.boost.padMul, this.events);
      this.events.push(EventType.GATE, k.id, inside);
    }
    this.gateOf[index] = inside;
  }

  /** @hot @param {KartState} k */
  collect(k) {
    const t = tuning.pickups;
    for (let i = 0; i < this.pickups.length; i++) {
      if (this.pickupT[i] > 0) continue;
      const p = this.pickups[i];
      const d = this.ahead(k, p.s);
      const side = k.track.lateral - p.lateral;
      if (d * d + side * side > t.radius * t.radius) continue;
      this.pickupT[i] = t.respawn;
      k.nitro = clamp01(k.nitro + (p.kind === 'churn' ? t.churnCharge : t.pumpkinCharge));
      this.events.push(EventType.PICKUP, k.id, i, k.nitro);
    }
  }

  /** @hot @param {KartState} k */
  hitObstacles(k) {
    if (k.invulnT > 0) return;
    const speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
    if (speed < tuning.obstacles.minSpeed) return;
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      const d = this.ahead(k, o.s);
      if (d > REACH || d < -REACH) continue;
      const side = k.track.lateral - this.obstacleLat[i];
      const reach = o.radius + tuning.kart.radius;
      if (d * d + side * side > reach * reach) continue;
      hitKart(k, this.events);
      this.events.push(EventType.OBSTACLE_HIT, k.id, i);
      return;
    }
  }
}

/** Spin, slow down, then drive on as an untouchable ghost. @hot @param {KartState} k @param {EventQueue} events */
export function hitKart(k, events) {
  const t = tuning.obstacles;
  k.hitT = t.spinTime;
  k.slowT = t.slowTime;
  k.invulnT = t.ghostTime;
  k.boostT = 0;
  k.driftCharge = 0;
  k.vx *= t.speedKeep;
  k.vz *= t.speedKeep;
  events.push(EventType.KART_HIT, k.id);
}

/** Burns the whole nitro tank. @hot @param {KartState} k @param {EventQueue} events */
export function useNitro(k, events) {
  const t = tuning.nitro;
  if (k.nitro < t.minCharge || k.slowT > 0 || k.respawnT > 0) return;
  startBoost(k, BoostKind.ITEM, t.fullDuration * k.nitro, t.mul, events);
  k.nitro = 0;
}

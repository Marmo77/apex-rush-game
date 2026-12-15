// @ts-check
// Seeded show events during a race: storm, UFO, chicken run, golden harvest. One at a time,
// announced a few seconds ahead and placed in front of the leader. All state is sim state.
import { tuning } from '../../core/config.js';
import { EventType, WorldEvent } from '../../core/enums.js';
import { clamp01, smoothstep } from '../../core/math.js';
import { Rng } from '../../core/rng.js';

/** @typedef {import('../kart/kart-state.js').KartState} KartState */

export const EVENT_ITEMS = 16; // chickens or golden pumpkins
export const EventPhase = Object.freeze({ WARNING: 0, START: 1, END: 2 });
const KINDS = [WorldEvent.HARVEST, WorldEvent.UFO, WorldEvent.CHICKENS, WorldEvent.STORM];
/** @type {Record<number, number>} */
const PLACE_AHEAD = {
  [WorldEvent.UFO]: 150,
  [WorldEvent.CHICKENS]: 235,
  [WorldEvent.HARVEST]: 130,
};

export class WorldEvents {
  /**
   * @param {import('../track/spec-compiler.js').Track} track
   * @param {import('../../core/events.js').EventQueue} events @param {boolean} enabled
   */
  constructor(track, events, enabled) {
    this.length = track.length;
    this.events = events;
    this.enabled = enabled;
    this.rng = new Rng(1);
    this.deck = KINDS.slice();
    this.itemS = new Float32Array(EVENT_ITEMS);
    this.itemLat = new Float32Array(EVENT_ITEMS);
    /** Golden pumpkins: s until it returns. Chickens: time since it was hit, 0 = untouched. */
    this.itemT = new Float32Array(EVENT_ITEMS);
    this.itemSide = new Int8Array(EVENT_ITEMS);
    this.itemDelay = new Float32Array(EVENT_ITEMS);
    this.next = 0;
    this.kind = /** @type {number} */ (WorldEvent.NONE);
    this.wait = 0;
    /** Seconds since the start; negative during the warning. */
    this.t = 0;
    this.duration = 0;
    this.s = 0;
    this.lateral = 0;
    this.phase = 0;
    /** Karts that already used the UFO beam, one bit each. */
    this.beamed = 0;
    this.reset(1);
  }

  /** @param {number} seed */
  reset(seed) {
    this.rng = new Rng(seed);
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = this.rng.int(i + 1);
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.next = 0;
    this.kind = WorldEvent.NONE;
    this.wait = tuning.events.first;
    this.t = this.duration = this.s = this.lateral = this.phase = 0;
    this.beamed = 0;
    this.itemT.fill(0);
  }

  /** Strength of the storm, 0..1. @hot */
  get storm() {
    if (this.kind !== WorldEvent.STORM) return 0;
    return smoothstep(-tuning.events.warn, 2, this.t) * smoothstep(0, 3, this.duration - this.t);
  }

  get active() {
    return this.kind !== WorldEvent.NONE && this.t >= 0;
  }

  /** @hot @param {KartState[]} karts @param {number} leaderS @param {boolean} open whether new events may start @param {number} dt */
  step(karts, leaderS, open, dt) {
    if (!this.enabled) return;
    if (this.kind === WorldEvent.NONE) {
      this.wait -= dt;
      if (this.wait <= 0 && open) this.announce(leaderS);
      return;
    }
    const before = this.t;
    this.t += dt;
    if (before < 0 && this.t >= 0) this.tell(EventPhase.START);
    this.stepKind(karts, dt);
    const grip = 1 - (1 - tuning.events.stormGrip) * this.storm;
    for (let i = 0; i < karts.length; i++) karts[i].weatherGrip = grip;
    if (this.t >= this.duration) this.finish();
  }

  /** @hot @param {number} phase */
  tell(phase) {
    this.events.push(EventType.WORLD_EVENT, -1, this.kind, phase);
  }

  /** @param {number} leaderS */
  announce(leaderS) {
    const t = tuning.events;
    this.kind = this.deck[this.next++ % this.deck.length];
    this.t = -t.warn;
    this.duration = t.duration[this.kind - 1];
    this.s = leaderS + (PLACE_AHEAD[this.kind] ?? 0);
    this.phase = this.rng.range(0, 2 * Math.PI);
    this.beamed = 0;
    this.itemT.fill(0);
    for (let i = 0; i < EVENT_ITEMS; i++) {
      const gold = this.kind === WorldEvent.HARVEST;
      this.itemS[i] = this.s + (gold ? i * 13 : this.rng.range(-16, 16));
      this.itemLat[i] = gold ? 4.6 * Math.sin(i * 0.62 + this.phase) : 0;
      this.itemSide[i] = this.rng.next() < 0.75 ? 1 : -1;
      this.itemDelay[i] = this.rng.range(0, 6);
    }
    this.tell(EventPhase.WARNING);
  }

  finish() {
    this.tell(EventPhase.END);
    this.kind = WorldEvent.NONE;
    const [lo, hi] = tuning.events.gap;
    this.wait = this.rng.range(lo, hi);
  }

  /** @hot @param {KartState[]} karts @param {number} dt */
  stepKind(karts, dt) {
    if (this.kind === WorldEvent.UFO) {
      this.s += tuning.events.ufoSpeed * dt;
      this.lateral = 4 * Math.sin(this.t * 0.55 + this.phase);
    } else if (this.kind === WorldEvent.CHICKENS) this.moveChickens(dt);
    else if (this.kind === WorldEvent.HARVEST) {
      for (let i = 0; i < EVENT_ITEMS; i++) this.itemT[i] = Math.max(0, this.itemT[i] - dt);
    }
    if (this.t < 0) return;
    for (let i = 0; i < karts.length; i++) {
      const k = karts[i];
      if (k.respawnT > 0) continue;
      if (this.kind === WorldEvent.UFO) this.beam(k);
      else if (this.kind === WorldEvent.CHICKENS) this.scatter(k);
      else if (this.kind === WorldEvent.HARVEST) this.harvest(k);
    }
  }

  /** Squared distance between a kart and a point of the lap. @hot @param {KartState} k @param {number} s @param {number} lateral */
  distance2(k, s, lateral) {
    const d = k.track.s - s;
    const ahead = d - this.length * Math.round(d / this.length);
    const side = k.track.lateral - lateral;
    return ahead * ahead + side * side;
  }

  /** @hot @param {KartState} k */
  beam(k) {
    const t = tuning.events;
    const bit = 1 << k.id;
    if ((this.beamed & bit) !== 0) return;
    if (this.distance2(k, this.s, this.lateral) > t.beamRadius * t.beamRadius) return;
    this.beamed |= bit;
    k.nitro = 1;
    this.events.push(EventType.BEAM, k.id);
  }

  /** @hot @param {number} dt */
  moveChickens(dt) {
    for (let i = 0; i < EVENT_ITEMS; i++) {
      if (this.itemT[i] > 0) {
        this.itemT[i] += dt;
        continue;
      }
      const run = clamp01((this.t - this.itemDelay[i]) / tuning.events.chickenRun);
      this.itemLat[i] = this.itemSide[i] * (13 - 26 * run);
    }
  }

  /** Chickens never get hurt: they fly up in a cloud of feathers and cost a little speed. @hot @param {KartState} k */
  scatter(k) {
    if (k.invulnT > 0) return;
    const t = tuning.events;
    for (let i = 0; i < EVENT_ITEMS; i++) {
      if (this.itemT[i] > 0) continue;
      const d2 = this.distance2(k, this.itemS[i], this.itemLat[i]);
      if (d2 > t.chickenRadius * t.chickenRadius) continue;
      this.itemT[i] = dtFloor;
      k.vx *= t.chickenKeep;
      k.vz *= t.chickenKeep;
      this.events.push(EventType.CHICKEN, k.id, i);
    }
  }

  /** @hot @param {KartState} k */
  harvest(k) {
    const { radius } = tuning.pickups;
    for (let i = 0; i < EVENT_ITEMS; i++) {
      if (this.itemT[i] > 0) continue;
      if (this.distance2(k, this.itemS[i], this.itemLat[i]) > radius * radius) continue;
      this.itemT[i] = tuning.events.goldRespawn;
      k.nitro = clamp01(k.nitro + tuning.events.goldCharge);
      this.events.push(EventType.GOLD, k.id, i, k.nitro);
    }
  }
}

const dtFloor = 1e-3; // "just hit"

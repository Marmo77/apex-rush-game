// @ts-check
// Computer opponent. It only produces an InputFrame, exactly like a human or a network player.
// Steering follows the racing line, shifted to the best of several lanes: around cows and karts,
// towards pumpkins and gates. Every rival has its own pace, nerve and attention.
import { tuning } from '../../core/config.js';
import { STEP } from '../../core/constants.js';
import { WorldEvent } from '../../core/enums.js';
import { clamp, wrapAngle } from '../../core/math.js';
import { Rng } from '../../core/rng.js';
import { EVENT_ITEMS } from '../course/world-events.js';
import { createTrackSample } from '../track/query.js';

/** @typedef {import('../kart/kart-state.js').KartState} KartState */
/** @typedef {import('../race/race-director.js').Race} Race */

const LANES = [-5.2, -3.9, -2.6, -1.3, 0, 1.3, 2.6, 3.9, 5.2];
const THINK_STEPS = 8;
const LOOK_BASE = 7; // m
const LOOK_TIME = 0.28; // s
const STEER_GAIN = 3.5;
const PLAN = 48; // m ahead that lanes are judged by
const LANE_RATE = 4.5; // m/s sideways change of plan
const STRAIGHT_SPEED = 33; // m/s, nitro is worth it when the next stretch allows this

export class RivalDriver {
  /** @param {Race} race @param {number} id */
  constructor(race, id) {
    this.race = race;
    this.id = id;
    this.target = createTrackSample();
    this.rng = new Rng(1);
    this.pace = 1;
    /** Seconds before GO at which this driver presses the throttle. */
    this.launchLead = 0;
    this.greed = 1;
    /** Chance to notice an obstacle. */
    this.care = 1;
    this.nitroAt = 0;
    this.sway = 0;
    this.lane = 0;
    this.goal = 0;
    this.wait = 0;
    this.blind = -1;
    this.seen = -1;
    this.reset(1, 1);
  }

  /** @param {number} seed @param {number} pace share of the top speed on dirt */
  reset(seed, pace) {
    const rng = new Rng(seed * 31 + this.id * 977);
    this.rng = rng;
    this.pace = pace * (1 - (this.id - 1) * tuning.rivals.spread + rng.range(-0.006, 0.006));
    this.launchLead = rng.range(0.15, 0.75);
    this.greed = rng.range(0.5, 1.4);
    this.care = rng.range(0.82, 0.97);
    this.nitroAt = rng.range(0.4, 0.95);
    this.sway = rng.range(0, 6.28);
    this.lane = 0;
    this.goal = 0;
    this.wait = this.id; // spread the thinking over the steps
    this.blind = -1;
    this.seen = -1;
  }

  /** @hot @param {import('../../core/input/input-frame.js').InputFrame} input @param {number} untilGo */
  ready(input, untilGo) {
    input.throttle = untilGo <= this.launchLead ? 1 : 0;
  }

  /** @hot @param {KartState} k @param {import('../../core/input/input-frame.js').InputFrame} input */
  think(k, input) {
    const { track, autopilot } = this.race;
    const speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
    if (--this.wait <= 0) {
      this.wait = THINK_STEPS;
      this.goal = this.chooseLane(k, speed);
    }
    this.lane += clamp(this.goal - this.lane, -LANE_RATE * STEP, LANE_RATE * STEP);
    const s = k.track.s + LOOK_BASE + speed * LOOK_TIME;
    const p = track.sampleAt(s, this.target, this.lane);
    const error = wrapAngle(Math.atan2(k.x - p.x, k.z - p.z) - k.yaw);
    const corner = autopilot.profile[k.track.seg] * tuning.rivals.cornerMargin;
    const boost = k.boostT > 0 ? k.boostMul : 1;
    const cruise = tuning.kart.topSpeed * tuning.terrain.DIRT.speed * this.pace * boost;
    const top = cruise * this.rubber(k);
    input.steer = clamp(error * STEER_GAIN, -1, 1);
    input.throttle = speed < Math.min(corner, top) ? 1 : 0;
    input.brake = speed > corner + 1 ? 1 : 0;
    input.drift = false;
    input.item = this.wantsNitro(k);
  }

  /** Keeps the pack together: faster behind the first human, slower ahead. @hot @param {KartState} k */
  rubber(k) {
    const { entries } = this.race;
    const gap = (entries[k.id].distance - entries[0].distance) * this.race.track.length;
    const t = tuning.rivals;
    return 1 - clamp(gap / t.rubberRange, -t.rubberUp, t.rubberDown);
  }

  /** @hot @param {KartState} k */
  wantsNitro(k) {
    if (k.nitro < this.nitroAt || k.boostT > 0) return false;
    const { profile } = this.race.autopilot;
    for (let i = 4; i <= 28; i += 8) {
      if (profile[(k.track.seg + i) % profile.length] < STRAIGHT_SPEED) return false;
    }
    return true;
  }

  /** Cheapest lane over the next metres. @hot @param {KartState} k @param {number} speed @returns {number} */
  chooseLane(k, speed) {
    const { track, time } = this.race;
    const ideal = track.racingLine(k.track.s + 16) + 0.9 * Math.sin(time * 0.4 + this.sway);
    let best = this.goal;
    let bestCost = Infinity;
    for (let i = 0; i < LANES.length; i++) {
      const lane = LANES[i];
      let cost = Math.abs(lane - ideal) * 0.55 + Math.abs(lane - this.lane) * 0.25;
      cost += this.obstacleCost(k, speed, lane) + this.trafficCost(k, speed, lane);
      cost -= this.prizes(k, lane) * this.greed;
      if (cost >= bestCost) continue;
      bestCost = cost;
      best = lane;
    }
    return best;
  }

  /** Distance from the kart to `s` along the lap, 0..length. @hot @param {KartState} k @param {number} s */
  ahead(k, s) {
    const { length } = this.race.track;
    const d = s - k.track.s;
    return d - length * Math.floor(d / length);
  }

  /** @hot @param {KartState} k @param {number} speed @param {number} lane */
  obstacleCost(k, speed, lane) {
    const { course, time } = this.race;
    let cost = 0;
    for (let i = 0; i < course.obstacles.length; i++) {
      const o = course.obstacles[i];
      const d = this.ahead(k, o.s);
      if (d > PLAN) continue;
      if (this.seen !== i) {
        this.seen = i;
        this.blind = this.rng.next() < this.care ? -1 : i; // now and then nobody looks
      }
      if (this.blind === i) continue;
      const side = Math.abs(course.lateralAt(i, time + d / Math.max(speed, 8)) - lane);
      if (side < o.radius + 2) cost += 9 * (1 - side / (o.radius + 2));
    }
    return cost;
  }

  /** @hot @param {KartState} k @param {number} speed @param {number} lane */
  trafficCost(k, speed, lane) {
    const { karts } = this.race.world;
    let cost = 0;
    for (let i = 0; i < karts.length; i++) {
      const other = karts[i];
      if (other === k || other.invulnT > 0) continue;
      const d = this.ahead(k, other.track.s);
      if (d > 14) continue;
      const slower = speed - Math.sqrt(other.vx * other.vx + other.vz * other.vz) > -1.5;
      const side = Math.abs(other.track.lateral - lane);
      if (slower && side < 2.2) cost += 4 * (1 - side / 2.2) * (1 - d / 20);
    }
    return cost;
  }

  /** @hot @param {KartState} k @param {number} lane */
  prizes(k, lane) {
    const { course, show } = this.race;
    let value = 0;
    for (let i = 0; i < course.gates.length; i++) {
      const d = this.ahead(k, course.gates[i].s);
      if (d < PLAN && Math.abs(course.gates[i].lateral - lane) < 1.6) value += 2.2;
    }
    if (k.nitro < 0.95) {
      for (let i = 0; i < course.pickups.length; i++) {
        const p = course.pickups[i];
        if (course.pickupT[i] > 0 || Math.abs(p.lateral - lane) > 1.2) continue;
        if (this.ahead(k, p.s) < PLAN) value += 1.2;
      }
    }
    if (show.kind === WorldEvent.UFO && this.ahead(k, show.s) < PLAN) {
      value += Math.max(0, 3 - Math.abs(show.lateral - lane));
    } else if (show.kind === WorldEvent.HARVEST) {
      for (let i = 0; i < EVENT_ITEMS; i++) {
        if (show.itemT[i] > 0 || this.ahead(k, show.itemS[i]) > 24) continue;
        if (Math.abs(show.itemLat[i] - lane) < 1) value += 1.5;
      }
    }
    return value;
  }
}

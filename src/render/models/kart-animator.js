// @ts-check
// Secondary motion of one kart, derived from the snapshot only: body springs, suspension,
// wheels, steering, driver's head, lights. Purely visual, so it runs on render time.
import { tuning } from '../../core/config.js';
import { Surface } from '../../core/enums.js';
import { clamp, clamp01, damp, wrapAngle } from '../../core/math.js';

const DEG = Math.PI / 180;
const MAX_ROLL = 5 * DEG;
const MAX_PITCH = 2.6 * DEG;
const ROLL_PER_G = 0.0026; // rad per m/s² of lateral acceleration
const PITCH_PER_G = 0.0021;
const SPRING_HZ = 2.4;
const SPRING_DAMPING = 0.5;
const MAX_SUBSTEP = 1 / 120;
const WHEEL_STEER = 26 * DEG;
const COUNTER_STEER = 0.85; // share of full lock shown against a drift
const MAX_SPIN = 19; // rad/s on screen; faster would alias into backwards rotation at 60 FPS
const HEAD_YAW = 16 * DEG;
const HOP_HEIGHT = 0.13;
const DROOP = 0.05; // wheels hang when airborne
/** Amplitude [m] and spatial frequency [rad/m] of bumps per surface. @type {Record<number, number[]>} */
const BUMPS = {
  [Surface.KERB]: [0.014, 4.2],
  [Surface.GRASS]: [0.016, 1.7],
  [Surface.GRAVEL]: [0.02, 2.3],
};
const SMOOTH = [0.0012, 3];

/** Damped spring towards a target. */
class Spring {
  constructor() {
    this.x = 0;
    this.v = 0;
  }

  /** @hot @param {number} target @param {number} dt */
  step(target, dt) {
    const w = 2 * Math.PI * SPRING_HZ;
    this.v += ((target - this.x) * w * w - 2 * SPRING_DAMPING * w * this.v) * dt;
    this.x += this.v * dt;
  }
}

export class KartAnimator {
  constructor() {
    this.roll = new Spring();
    this.pitch = new Spring();
    this.heave = new Spring();
    this.lateral = 0;
    this.longitudinal = 0;
    this.vy = 0;
    this.lastYaw = 0;
    this.lastSpeed = 0;
    this.lastY = 0;
    this.time = 0;
    this.ready = false;
    /** Read by the fleet. */
    this.wheelSpin = 0;
    this.wheelSteer = 0;
    this.headYaw = 0;
    this.headRoll = 0;
    this.lift = 0;
    this.stretch = 1;
    this.wheelLift = new Float32Array(4);
    this.brake = 0;
    this.boost = 0;
    this.heat = 0;
    /** Forces on loose parts: backwards, speed share, sideways. */
    this.back = new Spring();
    this.side = new Spring();
    this.speed01 = 0;
  }

  /** @hot @param {import('../../sim/snapshot.js').KartView} k @param {number} dt */
  update(k, dt) {
    if (dt <= 0) return;
    const yaw = Math.atan2(2 * (k.qx * k.qz + k.qw * k.qy), 1 - 2 * (k.qx * k.qx + k.qy * k.qy));
    const jump = Math.abs(k.y - this.lastY) > 3 || Math.abs(k.speed - this.lastSpeed) > 25;
    if (!this.ready || jump) {
      this.lastYaw = yaw;
      this.lastSpeed = k.speed;
      this.lastY = k.y;
      this.ready = true;
    }
    this.time += dt;
    const yawRate = wrapAngle(yaw - this.lastYaw) / dt;
    this.lateral = damp(this.lateral, yawRate * k.speed, 11, dt);
    this.longitudinal = damp(this.longitudinal, (k.speed - this.lastSpeed) / dt, 9, dt);
    const vy = damp(this.vy, (k.y - this.lastY) / dt, 20, dt);
    const push = clamp(((this.vy - vy) / dt) * 0.0022, -0.05, 0.03);
    this.vy = vy;
    this.lastYaw = yaw;
    this.lastSpeed = k.speed;
    this.lastY = k.y;
    this.speed01 = clamp01(k.speed / tuning.kart.topSpeed);
    this.stepSprings(push, dt);
    this.updateWheels(k, dt);
    this.updateLights(k, dt);
    const steer = clamp(k.steerVis, -1, 1);
    this.headYaw = damp(this.headYaw, steer * HEAD_YAW + k.driftDir * 0.12, 9, dt);
    this.headRoll = damp(this.headRoll, clamp(this.lateral * 0.005, -0.2, 0.2), 6, dt);
    this.lift = Math.sin(Math.PI * clamp01(k.hop01)) * HOP_HEIGHT;
    this.stretch = damp(this.stretch, k.boosting ? 1.02 : 1, 10, dt);
  }

  /** @hot @param {number} push heave target @param {number} dt */
  stepSprings(push, dt) {
    const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP - 1e-6));
    const h = dt / steps;
    const roll = clamp(-this.lateral * ROLL_PER_G, -MAX_ROLL, MAX_ROLL); // leans out of the corner
    const pitch = clamp(this.longitudinal * PITCH_PER_G, -MAX_PITCH, MAX_PITCH); // squat and dive
    for (let i = 0; i < steps; i++) {
      this.roll.step(roll, h);
      this.pitch.step(pitch, h);
      this.heave.step(push, h);
      this.back.step(clamp(this.longitudinal / 14, -1.6, 1), h);
      this.side.step(clamp(-this.lateral / 22, -1, 1), h);
    }
  }

  /** @hot @param {import('../../sim/snapshot.js').KartView} k @param {number} dt */
  updateWheels(k, dt) {
    const rate = k.speed / tuning.kart.wheelRadius;
    this.wheelSpin -= Math.min(rate, MAX_SPIN) * dt * (k.reversing ? -1 : 1);
    this.wheelSpin = wrapAngle(this.wheelSpin);
    const counter = k.driftDir === 0 ? 0 : -k.driftDir * COUNTER_STEER + k.steerVis * 0.35;
    const target = k.driftDir === 0 ? k.steerVis : counter;
    this.wheelSteer = damp(this.wheelSteer, clamp(target, -1, 1) * WHEEL_STEER, 18, dt);
    const bump = BUMPS[k.surface] ?? SMOOTH;
    const moving = Math.min(1, k.speed / 8);
    for (let i = 0; i < 4; i++) {
      const phase = k.s * bump[1] + (i < 2 ? 0 : 2.2 * bump[1]) + (i % 2) * 1.9;
      const target = k.airborne ? -DROOP : Math.sin(phase) * bump[0] * moving;
      this.wheelLift[i] = damp(this.wheelLift[i], target, 30, dt);
    }
  }

  /** @hot @param {import('../../sim/snapshot.js').KartView} k @param {number} dt */
  updateLights(k, dt) {
    this.brake = damp(this.brake, k.braking, 25, dt);
    this.boost = damp(this.boost, k.boosting ? 1 : 0, k.boosting ? 22 : 7, dt);
    const load = k.braking * clamp01(k.speed / 20);
    this.heat = damp(this.heat, load, load > this.heat ? 3 : 0.9, dt);
  }
}

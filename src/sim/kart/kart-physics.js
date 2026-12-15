// @ts-check
// One fixed step of the arcade kart model. The order of operations is part of the spec.
import { tuning } from '../../core/config.js';
import { EventType, Surface } from '../../core/enums.js';
import { approach, clamp, lerp, smoothstep } from '../../core/math.js';
import { stepDrift } from './drift.js';
import { collideWalls, stepVertical } from './ground.js';
import { DriftPhase, updateQuat } from './kart-state.js';

/** @typedef {import('./kart-state.js').KartState} KartState */
/** @typedef {import('../../core/events.js').EventQueue} EventQueue */
/** @typedef {import('../../core/input/input-frame.js').InputFrame} InputFrame */
/** @typedef {import('./ground.js').TrackApi} TrackApi */

const surfaces = tuning.surfaces;
/** Tuning rows indexed by the Surface enum; OUT behaves like gravel. */
const SURFACE_TUNING = [
  surfaces.ASPHALT,
  surfaces.KERB,
  surfaces.GRASS,
  surfaces.GRAVEL,
  surfaces.BOOST,
  surfaces.OIL,
  surfaces.GRAVEL,
  tuning.terrain.DIRT,
  tuning.terrain.MUD,
  tuning.terrain.SAND,
];
const IDLE_THROTTLE = 0.05;
const REVERSE_BELOW = 0.5; // m/s

/** @hot @param {KartState} k @param {number} target @param {number} dt */
function updateSteer(k, target, dt) {
  const t = tuning.kart;
  const rate = Math.abs(target) < Math.abs(k.steer) ? t.steerReturnRate : t.steerRiseRate;
  k.steer = approach(k.steer, clamp(target, -1, 1), rate * dt);
}

/** @hot @param {KartState} k @param {number} dt @param {EventQueue} events */
function updateSurface(k, dt, events) {
  if (k.airborne) return; // keeps what it took off from
  k.surface = k.track.surface;
  const row = SURFACE_TUNING[k.surface];
  const blend = 1 - Math.exp(-dt / surfaces.blendTime);
  k.surfSpeed += (row.speed - k.surfSpeed) * blend;
  k.surfGrip += (row.grip - k.surfGrip) * blend;
  const { ASPHALT, KERB, DIRT, BOOST, OIL } = Surface;
  const at = k.surface;
  const offroad = at !== ASPHALT && at !== DIRT && at !== KERB && at !== BOOST && at !== OIL;
  if (offroad === k.offroad) return;
  k.offroad = offroad;
  events.push(EventType.OFFROAD, k.id, offroad ? 1 : 0);
}

/** Engine, brakes, drag and slope. @hot @param {KartState} k @param {number} vF @param {number} throttle @param {number} brake @param {number} dt */
function longitudinalAccel(k, vF, throttle, brake, dt) {
  const t = tuning.kart;
  const boosting = k.boostT > 0;
  const slow = k.slowT > 0 ? tuning.obstacles.slowMul : 1;
  const vMax = t.topSpeed * k.surfSpeed * slow * (boosting ? k.boostMul : 1);
  let a = 0;
  if (!k.airborne) {
    const drive = boosting ? 1 : throttle;
    const power = t.accel0 * (boosting ? tuning.boost.accelMul : 1);
    const exponent = boosting ? tuning.boost.accelExp : t.accelExp;
    a += power * (1 - Math.pow(Math.max(vF, 0) / vMax, exponent)) * drive;
    if (vF > vMax) a -= t.overspeedDrag * (vF - vMax);
    if (vF > REVERSE_BELOW) a -= Math.min(t.brakeDecel * brake, vF / dt);
    else if (vF > -t.reverseMax) a -= t.reverseAccel * brake;
    const p = k.track;
    const alongTrack = -Math.sin(k.yaw) * p.tx - Math.cos(k.yaw) * p.tz;
    a -= t.gravity * t.slopeAccelFactor * p.ty * alongTrack;
  }
  if (throttle < IDLE_THROTTLE)
    a -= (t.dragLin * vF + t.dragQuad * vF * Math.abs(vF)) * (1 - throttle);
  return a;
}

/** Yaw rate at full steer [rad/s]. @hot @param {number} speed */
export function maxYawRate(speed) {
  const t = tuning.kart;
  return lerp(t.yawRateLow, t.yawRateHigh, smoothstep(t.yawSpeedLo, t.yawSpeedHi, speed));
}

/** @hot @param {KartState} k @param {number} vF @param {number} dt */
function updateYaw(k, vF, dt) {
  const t = tuning.kart;
  const d = tuning.drift;
  const speed = Math.abs(vF);
  const max = maxYawRate(speed);
  let target = k.steer * max * Math.min(1, speed / t.yawStandstillSpeed) * (vF < 0 ? -1 : 1);
  if (k.driftPhase === DriftPhase.DRIFTING) {
    const scale = Math.min(d.driftYawMax, max * d.driftYawScale);
    target = k.driftDir * (d.driftYawBase + d.driftYawVar * k.steer * k.driftDir) * scale;
  }
  if (k.airborne) target *= t.airSteerFactor;
  k.yawRate += (target - k.yawRate) * (1 - Math.exp(-t.yawResponse * dt));
  k.yaw += k.yawRate * dt;
}

/** @hot @param {KartState} k @param {number} dt */
function alignUp(k, dt) {
  const t = tuning.kart;
  const air = k.airborne;
  const blend = 1 - Math.exp(-(air ? t.airUpAlignRate : t.upAlignRate) * dt);
  const x = lerp(k.upx, air ? 0 : k.track.nx, blend);
  const y = lerp(k.upy, air ? 1 : k.track.ny, blend);
  const z = lerp(k.upz, air ? 0 : k.track.nz, blend);
  const inv = 1 / Math.sqrt(x * x + y * y + z * z);
  k.upx = x * inv;
  k.upy = y * inv;
  k.upz = z * inv;
  updateQuat(k);
}

/**
 * Sideways speed decays by grip and is (partly) converted into forward speed. Velocity keeps its
 * direction while the kart yaws, which is what creates the slip angle.
 * @hot @param {KartState} k @param {number} throttle @param {number} brake @param {boolean} drift
 * @param {number} dt @param {EventQueue} events
 */
function stepVelocity(k, throttle, brake, drift, dt, events) {
  const t = tuning.kart;
  const fx = -Math.sin(k.yaw);
  const fz = -Math.cos(k.yaw);
  let vF = k.vx * fx + k.vz * fz;
  let vR = k.vx * -fz + k.vz * fx; // right = (-fz, fx)
  vF += longitudinalAccel(k, vF, throttle, brake, dt) * dt;
  stepDrift(k, drift, vF, vR, dt, events);
  if (!k.airborne) {
    const drifting = k.driftPhase === DriftPhase.DRIFTING;
    const before = vR * vR;
    vR *= Math.exp(-(drifting ? t.gripDrift : t.gripNormal) * k.surfGrip * k.weatherGrip * dt);
    const gain = (before - vR * vR) * (drifting ? t.slipKeepDrift : t.slipKeepNormal);
    vF = Math.sqrt(vF * vF + gain) * (vF < 0 ? -1 : 1);
  }
  k.vForward = vF;
  k.vx = fx * vF - fz * vR;
  k.vz = fz * vF + fx * vR;
}

/**
 * @hot @param {KartState} k @param {InputFrame} input @param {number} dt
 * @param {TrackApi} track @param {EventQueue} events
 */
export function stepKart(k, input, dt, track, events) {
  const locked = k.spinT > 0 || k.respawnT > 0;
  updateSteer(k, locked ? 0 : input.steer, dt);
  updateSurface(k, dt, events);
  stepVelocity(
    k,
    locked ? 0 : input.throttle,
    locked ? 0 : input.brake,
    !locked && input.drift,
    dt,
    events
  );
  updateYaw(k, k.vForward, dt);
  k.x += k.vx * dt;
  k.z += k.vz * dt;
  track.query(k.x, k.z, k.y, k.track.seg, k.track);
  collideWalls(k, track, events);
  stepVertical(k, dt, events);
  alignUp(k, dt);
  k.wheelRoll += (k.vForward / tuning.kart.wheelRadius) * dt;
  k.boostT = Math.max(0, k.boostT - dt);
  k.spinT = Math.max(0, k.spinT - dt);
  k.respawnT = Math.max(0, k.respawnT - dt);
  k.invulnT = Math.max(0, k.invulnT - dt);
  if (!Number.isFinite(k.x + k.y + k.z + k.vx + k.vz + k.yaw + k.upx + k.driftCharge)) {
    throw new Error(`Kart ${k.id}: non-finite state, input ${JSON.stringify(input)}`);
  }
}

/** Puts a kart at rest on the track, facing the travel direction. @param {KartState} k @param {TrackApi} track @param {number} s @param {number} lateral */
export function placeKart(k, track, s, lateral) {
  const p = track.sampleAt(s, k.track, lateral);
  k.x = p.x;
  k.z = p.z;
  k.y = p.y + tuning.kart.hover;
  k.groundY = p.y;
  k.yaw = Math.atan2(-p.tx, -p.tz);
  k.upx = p.nx;
  k.upy = p.ny;
  k.upz = p.nz;
  k.vx = k.vy = k.vz = k.vForward = k.yawRate = k.steer = 0;
  k.driftPhase = DriftPhase.IDLE;
  k.driftDir = k.driftCharge = k.driftTier = k.hopT = k.airT = 0;
  k.slowT = k.hitT = 0;
  k.boostT = k.spinT = k.respawnT = k.invulnT = 0;
  k.wheelRoll = 0;
  k.airborne = k.offroad = k.wallContact = false;
  k.surfSpeed = k.surfGrip = 1;
  updateQuat(k);
}

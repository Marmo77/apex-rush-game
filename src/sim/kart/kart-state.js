// @ts-check
import { Surface } from '../../core/enums.js';
import { createTrackSample } from '../track/query.js';

/** Drift automaton phases. */
export const DriftPhase = Object.freeze({ IDLE: 0, HOP: 1, DRIFTING: 2 });

/** State written by the course and by race rules, not by the driving physics. */
const courseState = () => ({
  /** Remaining time of the slowdown and of the visual spin after a hit. */
  slowT: 0,
  hitT: 0,
  /** Nitro tank, 0..1. Survives a respawn. */
  nitro: 0,
  /** 0 -> 1 while in the tow of another kart. */
  towT: 0,
  /** Grip multiplier of the weather. */
  weatherGrip: 1,
});

/** Full simulation state of one kart; allocated once. @param {number} id */
export function createKartState(id) {
  return {
    id,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    /** Vertical speed; while grounded it follows the (smoothed) ground. */
    vy: 0,
    vz: 0,
    yaw: 0,
    yawRate: 0,
    upx: 0,
    upy: 1,
    upz: 0,
    steer: 0,
    /** Speed along the heading from the last step; negative in reverse. */
    vForward: 0,
    driftPhase: /** @type {number} */ (DriftPhase.IDLE),
    driftHeld: false,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    hopT: 0,
    /** Time since the drift button was pressed. */
    hopAge: 0,
    airT: 0,
    boostT: 0,
    boostMul: 1,
    boostKind: 0,
    spinT: 0,
    respawnT: 0,
    /** Protection after a respawn. */
    invulnT: 0,
    ...courseState(),
    airborne: false,
    offroad: false,
    /** Surface multipliers blended over time. */
    surfSpeed: 1,
    surfGrip: 1,
    surface: /** @type {number} */ (Surface.ASPHALT),
    groundY: 0,
    wallContact: false,
    wheelRoll: 0,
    /** Track coordinates of the current position. */
    track: createTrackSample(),
    /** Pose before the last step, for render interpolation. */
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    prevSteer: 0,
    prevWheelRoll: 0,
    prevQuat: new Float64Array([0, 0, 0, 1]),
    quat: new Float64Array([0, 0, 0, 1]),
  };
}

/** @typedef {ReturnType<typeof createKartState>} KartState */

/** Saves the pose that the next step starts from. @hot @param {KartState} k */
export function storePreviousPose(k) {
  k.prevX = k.x;
  k.prevY = k.y;
  k.prevZ = k.z;
  k.prevSteer = k.steer;
  k.prevWheelRoll = k.wheelRoll;
  k.prevQuat.set(k.quat);
}

/** Orientation = heading, then tilt from world up to kart up. @hot @param {KartState} k */
export function updateQuat(k) {
  const w = 1 + k.upy; // > 0: the up vector never points down
  const inv = 1 / Math.sqrt(k.upx * k.upx + k.upz * k.upz + w * w);
  const ax = k.upz * inv;
  const az = -k.upx * inv;
  const aw = w * inv;
  const sy = Math.sin(k.yaw * 0.5);
  const cy = Math.cos(k.yaw * 0.5);
  k.quat[0] = ax * cy - az * sy;
  k.quat[1] = aw * sy;
  k.quat[2] = az * cy + ax * sy;
  k.quat[3] = aw * cy;
}

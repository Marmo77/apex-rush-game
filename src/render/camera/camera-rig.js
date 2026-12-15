// @ts-check
// Player camera: chase, far and cockpit framing, look-back, FOV and roll.
import { PerspectiveCamera } from 'three';
import { tuning } from '../../core/config.js';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../../core/constants.js';
import { EventType } from '../../core/enums.js';
import { clamp01, damp, lerp, wrapAngle } from '../../core/math.js';
import { CameraShake } from './shake.js';

const DEG = Math.PI / 180;
const TELEPORT_M = 8; // a bigger jump between frames is a reset, not motion

export const CameraMode = Object.freeze({ CHASE: 0, FAR: 1, COCKPIT: 2 });
const MODE_COUNT = 3;

export class CameraRig {
  /** @param {boolean} reduceMotion disables shake, roll and the FOV kick */
  constructor(reduceMotion) {
    this.camera = new PerspectiveCamera(tuning.camera.fov, STAGE_WIDTH / STAGE_HEIGHT, 0.2, 1500);
    this.reduceMotion = reduceMotion;
    this.mode = /** @type {number} */ (CameraMode.CHASE);
    this.shake = new CameraShake();
    this.ready = false;
    this.kartX = 0;
    this.kartZ = 0;
    this.yaw = 0;
    this.driftYaw = 0;
    this.slope = 0;
    /** Smoothed kart height and its rate (critically damped spring). */
    this.y = 0;
    this.vy = 0;
    this.distance = 0;
    this.height = 0;
    this.ahead = 0;
    this.roll = 0;
    this.fov = tuning.camera.fov;
    this.kick = 0;
  }

  nextMode() {
    this.mode = (this.mode + 1) % MODE_COUNT;
  }

  /** @hot */
  framing() {
    const c = tuning.camera;
    if (this.mode === CameraMode.FAR) return c.far;
    return this.mode === CameraMode.COCKPIT ? c.cockpit : c;
  }

  /** @hot @param {number} target @param {number} dt */
  followHeight(target, dt) {
    const w = 2 * Math.PI * tuning.camera.posHz;
    const decay = Math.exp(-w * dt);
    const offset = this.y - target;
    const temp = (this.vy + w * offset) * dt;
    this.y = target + (offset + temp) * decay;
    this.vy = (this.vy - w * temp) * decay;
  }

  /** @hot @param {import('../../sim/snapshot.js').Snapshot} snapshot @param {number} speed01 @param {number} dt */
  updateLens(snapshot, speed01, dt) {
    const c = tuning.camera;
    const { events, player, playerIdx } = snapshot;
    this.kick *= Math.exp(-dt / c.fovKickDecay);
    for (let i = 0; i < events.count; i++) {
      const e = events.at(i);
      if (e.type === EventType.BOOST_START && e.kart === playerIdx) this.kick = c.fovKick;
    }
    const target = c.fov + c.fovBoost * player.boostT01 + c.fovSpeed * speed01;
    this.fov = damp(this.fov, target, 1 / c.fovLag, dt);
    const fov = this.fov + (this.reduceMotion ? 0 : this.kick);
    if (Math.abs(fov - this.camera.fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** Starts from the settled pose. @hot @param {number} yaw @param {number} y */
  snap(yaw, y) {
    const frame = this.framing();
    this.yaw = yaw;
    this.driftYaw = this.slope = this.roll = this.vy = 0;
    this.y = y;
    this.distance = frame.distance;
    this.height = frame.height;
    this.ahead = frame.lookAhead;
    this.ready = true;
  }

  /**
   * Smoothing works on offsets relative to the kart, never on world x/z: uneven frame times then
   * cannot make the kart jitter on screen.
   * @hot @param {import('../../sim/snapshot.js').Snapshot} snapshot @param {number} dt
   * @param {boolean} lookBack
   */
  update(snapshot, dt, lookBack) {
    const c = tuning.camera;
    const k = snapshot.karts[snapshot.playerIdx];
    const yaw = Math.atan2(2 * (k.qx * k.qz + k.qw * k.qy), 1 - 2 * (k.qx * k.qx + k.qy * k.qy));
    const slope = 2 * (k.qw * k.qx - k.qy * k.qz);
    const jump = Math.abs(k.x - this.kartX) + Math.abs(k.z - this.kartZ);
    if (!this.ready || jump > TELEPORT_M) this.snap(yaw, k.y);
    this.kartX = k.x;
    this.kartZ = k.z;
    const cockpit = this.mode === CameraMode.COCKPIT;
    const speed01 = clamp01(k.speed / tuning.kart.topSpeed);
    const frame = this.framing();
    const stretch = cockpit ? 0 : c.speedStretch * speed01;
    const blend = 1 / c.modeBlend;
    this.distance = damp(this.distance, frame.distance + stretch, blend, dt);
    this.height = damp(this.height, frame.height, blend, dt);
    this.ahead = damp(this.ahead, frame.lookAhead, blend, dt);
    this.yaw = wrapAngle(yaw + damp(wrapAngle(this.yaw - yaw), 0, 1 / c.yawLag, dt));
    const driftYaw = cockpit ? 0 : k.driftDir * c.driftYawOffsetDeg * DEG;
    this.driftYaw = damp(this.driftYaw, driftYaw, 1 / c.driftYawLag, dt);
    this.slope = damp(this.slope, slope, 1 / c.yawLag, dt);
    this.roll = damp(this.roll, k.steerVis * speed01 * c.rollDeg * DEG, 1 / c.rollLag, dt);
    this.followHeight(k.y, dt);
    this.shake.update(snapshot, dt);
    this.updateLens(snapshot, speed01, dt);
    this.place(k.x, k.z, cockpit ? lerp(this.y, k.y, 0.8) : this.y, lookBack);
  }

  /** @hot @param {number} x @param {number} z @param {number} y @param {boolean} lookBack */
  place(x, z, y, lookBack) {
    const { camera, shake } = this;
    const back = lookBack ? -1 : 1;
    const distance = lookBack ? tuning.camera.lookBackDistance : this.distance;
    const yaw = this.yaw + this.driftYaw;
    const sin = Math.sin(yaw) * back;
    const cos = Math.cos(yaw) * back;
    const slope = this.slope * back;
    const still = this.reduceMotion ? 0 : 1;
    camera.position.set(
      x + sin * distance + cos * shake.x * still,
      y - slope * distance + this.height + shake.y * still,
      z + cos * distance - sin * shake.x * still
    );
    const cockpit = this.mode === CameraMode.COCKPIT && !lookBack;
    const lookY = y + slope * this.ahead + (cockpit ? this.height : 0);
    camera.lookAt(x - sin * this.ahead, lookY, z - cos * this.ahead);
    camera.rotateZ((this.roll * back + shake.roll) * still);
  }
}

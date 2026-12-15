// @ts-check
// Owns all simulation state and advances it by fixed steps.
import { tuning } from '../core/config.js';
import { STEP } from '../core/constants.js';
import { EventType } from '../core/enums.js';
import { createInputFrame } from '../core/input/input-frame.js';
import { clamp01, lerp, quatSlerp } from '../core/math.js';
import { placeKart, stepKart } from './kart/kart-physics.js';
import { createKartState, DriftPhase, storePreviousPose } from './kart/kart-state.js';

const PLAYER = 0;
const quat = new Float64Array(4);

export class World {
  /**
   * @param {import('./track/spec-compiler.js').Track} track
   * @param {import('../core/events.js').EventQueue} events
   * @param {number} [kartCount]
   */
  constructor(track, events, kartCount = 1) {
    this.track = track;
    this.events = events;
    this.steps = 0;
    this.karts = Array.from({ length: kartCount }, (_, id) => createKartState(id));
    /** Controls per kart; the owner (player input or AI) fills them before `step`. */
    this.inputs = this.karts.map(() => createInputFrame());
    this.placeOnGrid();
  }

  placeOnGrid() {
    this.karts.forEach((k, i) => {
      const slot = this.track.markers.gridSlots[i];
      placeKart(k, this.track, slot.s, slot.lateral);
      storePreviousPose(k);
    });
  }

  /** Advances by exactly one STEP. @hot */
  step() {
    for (let i = 0; i < this.karts.length; i++) {
      const k = this.karts[i];
      storePreviousPose(k);
      if (this.inputs[i].reset) this.resetKart(k);
      stepKart(k, this.inputs[i], STEP, this.track, this.events);
    }
    this.steps++;
  }

  /** Back to the centreline, at rest. Free driving only; races use race/respawn.js. @hot @param {import('./kart/kart-state.js').KartState} k */
  resetKart(k) {
    placeKart(k, this.track, k.track.s, 0);
    storePreviousPose(k); // no interpolation across the teleport
    this.events.push(EventType.RESPAWN, k.id);
  }

  /** Writes the state interpolated between the last two steps. @hot @param {import('./snapshot.js').Snapshot} out @param {number} alpha */
  fillSnapshot(out, alpha) {
    out.alpha = alpha;
    out.t = Math.max(0, this.steps - 1 + alpha) * STEP;
    for (let i = 0; i < this.karts.length; i++) this.fillKart(this.karts[i], out.karts[i], alpha);
    const k = this.karts[PLAYER];
    const { player } = out;
    const input = this.inputs[PLAYER];
    const { tierThresholds } = tuning.drift;
    player.speedMps = out.karts[PLAYER].speed;
    player.throttle = input.throttle;
    player.brake = input.brake;
    player.steer = k.steer;
    player.driftTier = k.driftTier;
    player.driftCharge01 = clamp01(k.driftCharge / tierThresholds[tierThresholds.length - 1]);
    player.boostT01 = clamp01(k.boostT / tuning.drift.boostDurations[2]);
    player.surface = k.surface;
    player.offroad = k.offroad;
    player.airborne = k.airborne;
    player.sector = k.track.sector;
  }

  /** @hot @param {import('./kart/kart-state.js').KartState} k @param {import('./snapshot.js').KartView} view @param {number} alpha */
  fillKart(k, view, alpha) {
    view.x = lerp(k.prevX, k.x, alpha);
    view.y = lerp(k.prevY, k.y, alpha);
    view.z = lerp(k.prevZ, k.z, alpha);
    quatSlerp(quat, k.prevQuat, k.quat, alpha);
    view.qx = quat[0];
    view.qy = quat[1];
    view.qz = quat[2];
    view.qw = quat[3];
    view.speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
    view.reversing = k.vForward < -0.1;
    view.steerVis = lerp(k.prevSteer, k.steer, alpha);
    view.wheelRoll = lerp(k.prevWheelRoll, k.wheelRoll, alpha);
    view.drifting = k.driftPhase === DriftPhase.DRIFTING;
    view.driftDir = view.drifting ? k.driftDir : 0;
    view.driftTier = k.driftTier;
    view.boosting = k.boostT > 0;
    view.hit01 = k.hitT / tuning.obstacles.spinTime;
    view.nitro = k.nitro;
    view.tow = k.towT;
    view.lateral = k.track.lateral;
    view.ghosting = k.invulnT > 0;
    view.surface = k.surface;
    view.airborne = k.airborne;
    view.braking = this.inputs[k.id].brake;
    view.hop01 = k.hopT / tuning.drift.hopTime;
    view.height = Math.max(0, k.y - k.groundY - tuning.kart.hover);
    view.s = k.track.s;
    view.lapProgress = k.track.s / this.track.length;
  }
}

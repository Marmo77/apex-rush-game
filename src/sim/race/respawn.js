// @ts-check
// Rescue: fade out (still coasting, no controls), teleport, fade in.
import { tuning } from '../../core/config.js';
import { EventType } from '../../core/enums.js';
import { placeKart } from '../kart/kart-physics.js';
import { storePreviousPose } from '../kart/kart-state.js';

/** @typedef {import('./race-entry.js').RaceEntry} RaceEntry */
/** @typedef {import('../kart/kart-state.js').KartState} KartState */
/** @typedef {import('../track/spec-compiler.js').Track} Track */

const STUCK_THROTTLE = 0.5;

/**
 * Where to put the kart: on the spot when it is between its last and next checkpoint, otherwise
 * back at the last one, so a rescue never skips a checkpoint.
 * @hot @param {RaceEntry} e @param {number} s @param {Track} track
 */
export function respawnS(e, s, track) {
  if (e.lastGate < 0) return s;
  const { checkpoints, length } = track;
  const last = checkpoints[e.lastGate];
  const passed = s - last - length * Math.floor((s - last) / length);
  const gap = checkpoints[e.nextGate] - last;
  return passed < gap - length * Math.floor(gap / length) ? s : last;
}

/**
 * @hot @param {RaceEntry} e @param {KartState} k
 * @param {import('../../core/input/input-frame.js').InputFrame} input
 * @param {boolean} manual reset requested by the driver @param {Track} track @param {number} dt
 * @param {import('../../core/events.js').EventQueue} events
 */
export function updateRespawn(e, k, input, manual, track, dt, events) {
  const t = tuning.respawn;
  if (e.respawning) {
    if (k.respawnT > t.fade) return;
    placeKart(k, track, respawnS(e, k.track.s, track), 0);
    storePreviousPose(k); // no interpolation across the teleport
    k.respawnT = t.fade;
    k.invulnT = t.invulnerable;
    e.respawning = false;
    e.prevS = k.track.s;
    events.push(EventType.RESPAWN, k.id);
    return;
  }
  const speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
  const pushing = input.throttle > STUCK_THROTTLE && k.respawnT === 0;
  e.stuckT = pushing && speed < t.stuckSpeed ? e.stuckT + dt : 0;
  e.outT = k.track.inBounds ? 0 : e.outT + dt;
  if (!manual && e.stuckT < t.stuckTime && e.outT < t.offTrackTime) return;
  e.respawning = true;
  e.stuckT = e.outT = 0;
  k.respawnT = 2 * t.fade;
}

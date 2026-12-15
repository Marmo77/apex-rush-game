// @ts-check
// Drift automaton: IDLE -> HOP -> DRIFTING -> boost.
import { tuning } from '../../core/config.js';
import { BoostKind, EventType } from '../../core/enums.js';
import { startBoost } from './boost.js';
import { DriftPhase } from './kart-state.js';

/** @typedef {import('./kart-state.js').KartState} KartState */
/** @typedef {import('../../core/events.js').EventQueue} EventQueue */

/** @hot @param {KartState} k */
function reset(k) {
  k.driftPhase = DriftPhase.IDLE;
  k.driftDir = 0;
  k.driftCharge = 0;
  k.driftTier = 0;
  k.hopT = 0;
}

/** Leaves the drift, paying out the boost when allowed. @hot @param {KartState} k @param {boolean} allowBoost @param {EventQueue} events */
export function endDrift(k, allowBoost, events) {
  if (k.driftPhase === DriftPhase.IDLE) return;
  const started = k.driftPhase === DriftPhase.DRIFTING;
  const tier = allowBoost ? k.driftTier : 0;
  reset(k);
  if (started) events.push(EventType.DRIFT_END, k.id, tier > 0 ? 1 : 0);
  if (tier === 0) return;
  const { boostDurations, boostMultipliers } = tuning.drift;
  startBoost(k, BoostKind.DRIFT, boostDurations[tier - 1], boostMultipliers[tier - 1], events);
}

/** @hot @param {KartState} k @param {number} dt @param {EventQueue} events */
function stepHop(k, dt, events) {
  const t = tuning.drift;
  k.hopT = Math.max(0, k.hopT - dt);
  k.hopAge += dt;
  if (k.driftDir === 0 && Math.abs(k.steer) > t.minSteer) k.driftDir = Math.sign(k.steer);
  if (k.hopT > 0) return;
  if (k.driftDir !== 0) {
    k.driftPhase = DriftPhase.DRIFTING;
    events.push(EventType.DRIFT_START, k.id, k.driftDir);
  } else if (k.hopAge >= t.hopMaxWait) {
    reset(k);
  }
}

/** @hot @param {KartState} k @param {number} slip rad @param {number} dt @param {EventQueue} events */
function charge(k, slip, dt, events) {
  const t = tuning.drift;
  if (slip * (180 / Math.PI) <= t.minSlipAngleDeg) return;
  const inward = Math.max(0, k.steer * k.driftDir);
  k.driftCharge += dt * (t.chargeBase + t.chargeInwardGain * inward);
  let tier = 0;
  while (tier < t.tierThresholds.length && k.driftCharge >= t.tierThresholds[tier]) tier++;
  if (tier <= k.driftTier) return; // an earned tier survives a wall brush
  k.driftTier = tier;
  events.push(EventType.DRIFT_TIER, k.id, tier);
}

/**
 * @hot @param {KartState} k @param {boolean} held drift control
 * @param {number} vF forward speed @param {number} vR sideways speed
 * @param {number} dt @param {EventQueue} events
 */
export function stepDrift(k, held, vF, vR, dt, events) {
  const t = tuning.drift;
  const pressed = held && !k.driftHeld;
  k.driftHeld = held;
  if (k.driftPhase === DriftPhase.IDLE) {
    if (!pressed || k.airborne || vF <= t.minSpeedFrac * tuning.kart.topSpeed) return;
    k.driftPhase = DriftPhase.HOP;
    k.hopT = t.hopTime;
    k.hopAge = 0;
  }
  const tooSlow = vF < t.cancelSpeedFrac * tuning.kart.topSpeed;
  if (!held || tooSlow || k.airT > t.airCancelTime) endDrift(k, true, events);
  else if (k.driftPhase === DriftPhase.HOP) stepHop(k, dt, events);
  else charge(k, Math.atan2(Math.abs(vR), vF), dt, events);
}

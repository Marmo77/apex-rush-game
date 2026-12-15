// @ts-check
// Ways to earn nitro by driving well: following a rival closely and drifting.
import { tuning } from '../../core/config.js';
import { clamp01 } from '../../core/math.js';
import { DriftPhase } from '../kart/kart-state.js';

/** @typedef {import('../kart/kart-state.js').KartState} KartState */

/** Whether `k` is in the tow of another kart. @hot @param {KartState} k @param {KartState[]} karts @param {number} length lap */
function inTow(k, karts, length) {
  const t = tuning.rivals;
  for (let i = 0; i < karts.length; i++) {
    const other = karts[i];
    if (other === k || other.respawnT > 0) continue;
    const d = other.track.s - k.track.s;
    const ahead = d - length * Math.round(d / length);
    if (ahead < 2.5 || ahead > t.towRange) continue;
    if (Math.abs(other.track.lateral - k.track.lateral) < t.towWidth) return true;
  }
  return false;
}

/** @hot @param {KartState[]} karts @param {number} length @param {number} dt */
export function chargeNitro(karts, length, dt) {
  const t = tuning.rivals;
  for (let i = 0; i < karts.length; i++) {
    const k = karts[i];
    const fast = k.vForward > tuning.kart.topSpeed * 0.5;
    const tow = fast && inTow(k, karts, length);
    k.towT = tow ? Math.min(1, k.towT + dt * 2) : Math.max(0, k.towT - dt * 3);
    let gain = k.towT >= 1 ? t.towCharge : 0;
    if (k.driftPhase === DriftPhase.DRIFTING) gain += t.driftCharge;
    if (gain > 0) k.nitro = clamp01(k.nitro + gain * dt);
  }
}

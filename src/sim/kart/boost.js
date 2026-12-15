// @ts-check
import { tuning } from '../../core/config.js';
import { EventType } from '../../core/enums.js';

/**
 * Starts or extends a boost; a weaker one never cuts a stronger one short.
 * @hot @param {import('./kart-state.js').KartState} k @param {number} kind BoostKind
 * @param {number} duration s @param {number} mul top speed multiplier
 * @param {import('../../core/events.js').EventQueue} events
 */
export function startBoost(k, kind, duration, mul, events) {
  const active = k.boostT > 0;
  k.boostMul = Math.min(active ? Math.max(k.boostMul, mul) : mul, tuning.boost.maxMul);
  k.boostT = Math.max(k.boostT, duration);
  k.boostKind = kind;
  events.push(EventType.BOOST_START, k.id, kind);
}

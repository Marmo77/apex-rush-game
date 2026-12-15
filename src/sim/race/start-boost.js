// @ts-check
// Launch timing: press and hold the throttle in the last moment before GO.
import { tuning } from '../../core/config.js';
import { BoostKind } from '../../core/enums.js';
import { startBoost } from '../kart/boost.js';

/** @typedef {import('./race-entry.js').RaceEntry} RaceEntry */

const PRESSED = 0.5;

/** Remembers when the throttle went down. @hot @param {RaceEntry} e @param {number} throttle @param {number} untilGo s */
export function trackThrottle(e, throttle, untilGo) {
  if (throttle < PRESSED) e.throttleLead = -1;
  else if (e.throttleLead < 0) e.throttleLead = untilGo;
}

/** @hot @param {RaceEntry} e @param {import('../kart/kart-state.js').KartState} k @param {import('../../core/events.js').EventQueue} events */
export function launch(e, k, events) {
  const t = tuning.boost;
  if (e.throttleLead < t.startWindow[0]) return;
  if (e.throttleLead <= t.startWindow[1]) {
    startBoost(k, BoostKind.START, t.startDuration, t.startMul, events);
  } else {
    e.throttleLockT = t.startEarlyPenalty; // wheelspin
  }
}

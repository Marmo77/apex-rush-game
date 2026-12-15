// @ts-check
import { tuning } from '../../core/config.js';
import { EventType } from '../../core/enums.js';

/** @hot @param {import('./race-entry.js').RaceEntry} e @param {import('../kart/kart-state.js').KartState} k @param {number} dt @param {import('../../core/events.js').EventQueue} events */
export function updateWrongWay(e, k, dt, events) {
  const t = tuning.race;
  const speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
  const along = k.vx * k.track.tx + k.vz * k.track.tz;
  const against = speed > t.wrongWaySpeed && along < t.wrongWayDot * speed;
  e.wrongT = against ? e.wrongT + dt : 0;
  const wrongWay = e.wrongT > t.wrongWayTime;
  if (wrongWay === e.wrongWay) return;
  e.wrongWay = wrongWay;
  events.push(EventType.WRONG_WAY, k.id, wrongWay ? 1 : 0);
}

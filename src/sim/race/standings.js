// @ts-check
import { EventType } from '../../core/enums.js';

/** @typedef {import('./race-entry.js').RaceEntry} RaceEntry */

/** @hot @param {RaceEntry} a @param {RaceEntry} b true when a is ahead of b */
function ahead(a, b) {
  if (a.finished !== b.finished) return a.finished;
  return a.finished ? a.totalTime < b.totalTime : a.distance > b.distance;
}

/**
 * Keeps `order` (kart indices, leader first) sorted and reports overtakes. Insertion sort: the
 * order barely changes between steps and ties keep their order.
 * @hot @param {Int32Array} order @param {RaceEntry[]} entries
 * @param {import('../../core/events.js').EventQueue} events
 */
export function updateStandings(order, entries, events) {
  for (let i = 1; i < order.length; i++) {
    const id = order[i];
    let j = i;
    for (; j > 0 && ahead(entries[id], entries[order[j - 1]]); j--) order[j] = order[j - 1];
    order[j] = id;
  }
  for (let i = 0; i < order.length; i++) {
    const e = entries[order[i]];
    if (e.place === i + 1) continue;
    events.push(EventType.PLACE_CHANGE, order[i], e.place, i + 1);
    e.place = i + 1;
  }
}

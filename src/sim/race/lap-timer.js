// @ts-check
// Checkpoints in sequence, laps, sectors. Crossing times are interpolated within the step.
import { STEP } from '../../core/constants.js';
import { EventType } from '../../core/enums.js';
import { clamp01 } from '../../core/math.js';

/** @typedef {import('./race-entry.js').RaceEntry} RaceEntry */
/** @typedef {import('../../core/events.js').EventQueue} EventQueue */
/** @typedef {import('../track/spec-compiler.js').Track} Track */

const MAX_STEP_M = 5; // more in one step is a teleport or a cut, not driving

/** Signed distance from `gate` to `s` along the loop, in [-length/2, length/2). @hot @param {number} s @param {number} gate @param {number} length */
function offsetFrom(s, gate, length) {
  const d = s - gate;
  return d - length * Math.floor(d / length + 0.5);
}

/** Share of the step that elapsed after crossing the gate forwards, or -1. @hot @param {number} from @param {number} to @param {number} gate @param {number} length */
function crossed(from, to, gate, length) {
  const a = offsetFrom(from, gate, length);
  const b = offsetFrom(to, gate, length);
  return a < 0 && b >= 0 && b - a < MAX_STEP_M ? b / (b - a) : -1;
}

/** @hot @param {RaceEntry} e @param {number} id @param {number} time @param {EventQueue} events */
function closeSector(e, id, time, events) {
  const k = e.sector;
  const elapsed = time - e.sectorStart;
  const best = e.bestSectors[k];
  e.sectorDelta[k] = best > 0 ? elapsed - best : 0;
  if (best === 0 || elapsed < best) e.bestSectors[k] = elapsed;
  e.sectorStart = time;
  events.push(EventType.SECTOR, id, k, e.sectorDelta[k]);
}

/** @hot @param {RaceEntry} e @param {number} id @param {number} time @param {number} laps @param {EventQueue} events */
function crossStartLine(e, id, time, laps, events) {
  if (e.lap === 0) {
    e.lap = 1; // the first lap is timed from GO
    return;
  }
  closeSector(e, id, time, events);
  e.sector = 0;
  e.lastLap = time - e.lapStart;
  e.lapStart = time;
  const isBest = e.bestLap === 0 || e.lastLap < e.bestLap;
  if (isBest) e.bestLap = e.lastLap;
  events.push(EventType.LAP, id, e.lap, e.lastLap, isBest ? 1 : 0);
  if (e.lap === laps) {
    e.finished = true;
    e.totalTime = time;
  } else {
    e.lap++;
  }
}

/**
 * @hot @param {RaceEntry} e @param {number} id kart index @param {number} s @param {number} time
 * @param {Track} track @param {number} laps @param {EventQueue} events
 */
export function updateLaps(e, id, s, time, track, laps, events) {
  const { checkpoints, sectorStarts, startLineS, length } = track;
  if (!e.finished) {
    e.totalTime = time;
    const late = crossed(e.prevS, s, checkpoints[e.nextGate], length);
    if (late >= 0) {
      e.lastGate = e.nextGate;
      e.nextGate = (e.nextGate + 1) % checkpoints.length;
      if (e.lastGate === 0) crossStartLine(e, id, time - late * STEP, laps, events);
    }
    if (e.lap > 0 && e.sector + 1 < sectorStarts.length) {
      const lateSector = crossed(e.prevS, s, sectorStarts[e.sector + 1], length);
      if (lateSector >= 0) {
        closeSector(e, id, time - lateSector * STEP, events);
        e.sector++;
      }
    }
  }
  e.prevS = s;
  const share = (s - startLineS) / length;
  const progress = share - Math.floor(share);
  // Rolled back over the line right after crossing it: still the same lap, slightly negative.
  const behind = e.lap > 0 && e.nextGate === 1 && progress > 0.5;
  e.lapProgress = behind || e.lap === 0 ? 0 : clamp01(progress);
  e.distance = e.lap + progress - (behind ? 1 : 0);
}

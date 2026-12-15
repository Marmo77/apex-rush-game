// @ts-check

/** Race bookkeeping of one kart. Times are seconds since GO; 0 in a "best" field means none yet. */
export function createRaceEntry() {
  return {
    /** Current lap; 0 until the start line is crossed for the first time. */
    lap: 0,
    nextGate: 0,
    lastGate: -1,
    sector: 0,
    prevS: 0,
    lapStart: 0,
    sectorStart: 0,
    lastLap: 0,
    bestLap: 0,
    bestSectors: new Float64Array(3),
    sectorDelta: new Float64Array(3),
    totalTime: 0,
    finished: false,
    dnf: false,
    announced: false,
    /** Laps + share of the lap, the sort key of the standings. */
    distance: 0,
    lapProgress: 0,
    place: 1,
    wrongT: 0,
    wrongWay: false,
    outT: 0,
    stuckT: 0,
    respawning: false,
    /** Time before GO at which the throttle was pressed; -1 while released. */
    throttleLead: -1,
    throttleLockT: 0,
  };
}

/** @typedef {ReturnType<typeof createRaceEntry>} RaceEntry */

/** @param {RaceEntry} e @param {number} s start position on the track @param {number} place */
export function resetRaceEntry(e, s, place) {
  const { bestSectors, sectorDelta } = e;
  Object.assign(e, createRaceEntry(), { bestSectors, sectorDelta, prevS: s, place });
  bestSectors.fill(0);
  sectorDelta.fill(0);
}

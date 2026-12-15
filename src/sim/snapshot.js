// @ts-check
// Read-only view of the simulation for render, ui and audio. Allocated once.
import { RaceState } from '../core/enums.js';
import { EVENT_ITEMS } from './course/world-events.js';

/** @param {number} id */
const createKartView = (id) => ({
  id,
  color: id,
  x: 0,
  y: 0,
  z: 0,
  qx: 0,
  qy: 0,
  qz: 0,
  qw: 1,
  speed: 0,
  reversing: false,
  steerVis: 0,
  wheelRoll: 0,
  susp: new Float32Array(4),
  drifting: false,
  driftDir: 0,
  driftTier: 0,
  boosting: false,
  shielded: false,
  hit01: 0,
  place: id + 1,
  lap: 0,
  lapProgress: 0,
  s: 0,
  bestLap: 0,
  lastLap: 0,
  totalTime: 0,
  finished: false,
  dnf: false,
  ghosting: false,
  surface: 0,
  airborne: false,
  braking: 0,
  /** 1 -> 0 during the hop that starts a drift. */
  hop01: 0,
  /** Height of the kart above the ground [m]. */
  height: 0,
  nitro: 0,
  /** 1 = in the tow of another kart. */
  tow: 0,
  lateral: 0,
});

/** @param {number} kartCount @param {import('../core/events.js').EventQueue} events @param {{pickups:any[], obstacles:any[]}} [markers] */
export function createSnapshot(
  kartCount,
  events,
  { pickups, obstacles } = { pickups: [], obstacles: [] }
) {
  return {
    t: 0,
    alpha: 0,
    raceState: /** @type {number} */ (RaceState.RACING),
    countdown: 0,
    lapsTotal: 0,
    playerIdx: 0,
    karts: Array.from({ length: kartCount }, (_, id) => createKartView(id)),
    player: {
      speedMps: 0,
      throttle: 0,
      brake: 0,
      steer: 0,
      driftTier: 0,
      driftCharge01: 0,
      boostT01: 0,
      surface: 0,
      offroad: false,
      airborne: false,
      item: 0,
      itemRoulette01: 0,
      wrongWay: false,
      respawn01: 0,
      lapTime: 0,
      lapBest: 0,
      sector: 0,
      sectorDelta: new Float32Array(3),
    },
    /** Live state of `track.markers.pickups` and `.obstacles`, same order. */
    course: {
      pickupT: new Float32Array(pickups.length),
      obstacleLat: new Float32Array(obstacles.length),
      obstacleDir: new Int8Array(obstacles.length),
    },
    /** Running show event; `itemT` as in sim/course/world-events.js. */
    show: {
      kind: 0,
      t: 0,
      duration: 0,
      s: 0,
      lateral: 0,
      storm: 0,
      itemS: new Float32Array(EVENT_ITEMS),
      itemLat: new Float32Array(EVENT_ITEMS),
      itemT: new Float32Array(EVENT_ITEMS),
      itemSide: new Int8Array(EVENT_ITEMS),
    },
    events,
  };
}

/** @typedef {ReturnType<typeof createSnapshot>} Snapshot */
/** @typedef {ReturnType<typeof createKartView>} KartView */

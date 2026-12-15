// @ts-check
// Everything placed on the track, resolved from segment-relative spec to s / lateral.
import { tuning } from '../../core/config.js';

const OBSTACLE_RADIUS = { cow: tuning.obstacles.cowRadius, bale: tuning.obstacles.baleRadius };
const BOX_ROW_HALF_WIDTH = 6; // m, item boxes spread over the asphalt

/** @typedef {{s:number, lateral:number}} Spot */

/** Boost gates, pickups and obstacles. @param {any} markers @param {(id:string, t?:number) => number} at */
function courseMarkers(markers, at) {
  /** @type {Spot[]} */
  const gates = (markers.gates ?? []).map((/** @type {any} */ g) => ({
    s: at(g.at, g.t),
    lateral: g.lateral,
  }));
  /** @type {(Spot & {kind:string})[]} */
  const pickups = (markers.pickups ?? []).flatMap((/** @type {any} */ p) =>
    p.laterals.map((/** @type {number} */ lateral) => ({ s: at(p.at, p.t), lateral, kind: p.kind }))
  );
  /** Standing (period 0) or walking between `lateral` and `to`. @type {(Spot & {kind:'cow'|'bale', to:number, period:number, phase:number, radius:number})[]} */
  const obstacles = (markers.obstacles ?? []).map((/** @type {any} */ o) => ({
    kind: o.kind,
    s: at(o.at, o.t),
    lateral: o.from ?? o.lateral,
    to: o.to ?? o.lateral,
    period: o.period ?? 0,
    phase: o.phase ?? 0,
    radius: OBSTACLE_RADIUS[/** @type {'cow'|'bale'} */ (o.kind)],
  }));
  return { gates, pickups, obstacles };
}

/** @param {any} spec @param {import('./closure.js').Segment[]} segments @param {number} length */
export function buildMarkers(spec, segments, length) {
  /** @param {string} id @param {number} [t] */
  const at = (id, t = 0) => {
    const g = segments.find((item) => item.id === id);
    if (!g) throw new Error(`Track marker refers to unknown segment '${id}'`);
    return (g.s0 + g.length * t) % length;
  };
  const start = spec.startLineS;
  const { markers, grid } = spec;

  /** @type {(Spot & {length:number})[]} */
  const boostPads = [];
  for (const pad of markers.boostPads) {
    for (let k = 0; k < (pad.count ?? 1); k++) {
      const s = (at(pad.at, pad.t) + k * (pad.gap ?? 0)) % length;
      boostPads.push({ s, lateral: pad.lateral, length: pad.len });
    }
  }
  /** @type {Spot[][]} */
  const itemRows = markers.itemBoxRows.map((/** @type {any} */ row) =>
    Array.from({ length: row.count }, (_, k) => ({
      s: at(row.at, row.t),
      lateral: BOX_ROW_HALF_WIDTH * (1 - (2 * k) / (row.count - 1)),
    }))
  );
  /** @type {Spot[]} */
  const gridSlots = [];
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.columns; c++) {
      const s = start - grid.poleBehindLineM - r * grid.rowSpacing;
      gridSlots.push({ s, lateral: c === 0 ? grid.lateral : -grid.lateral });
    }
  }
  const { countPerLap } = spec.checkpoints;
  const checkpoints = Float32Array.from(
    { length: countPerLap },
    (_, k) => (start + (k * length) / countPerLap) % length
  );
  const sectorStarts = Float64Array.from(spec.sectors, (/** @type {any} */ sector) =>
    sector.startsAt.endsWith('@startLine') ? start : at(sector.startsAt)
  );
  /** @type {(Spot & {width:number, length:number, rise:number})[]} */
  const jumps = markers.jumps.map((/** @type {any} */ j) => ({ ...j, s: at(j.at, j.t) }));
  return {
    ...courseMarkers(markers, at),
    boostPads,
    itemRows,
    gridSlots,
    checkpoints,
    sectorStarts,
    jumps,
  };
}

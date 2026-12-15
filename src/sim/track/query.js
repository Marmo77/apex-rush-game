// @ts-check
// World position -> track coordinates. Amortised O(1): walk from the hint, else spatial grid.
import { Surface } from '../../core/enums.js';
import { clamp01 } from '../../core/math.js';
import { surfaceAt } from './surfaces.js';

/**
 * Point on the track surface. x,y,z = surface point at (s, lateral), n = surface
 * normal, t = unit travel direction, curvature + = left, wallLat = wall distance from the
 * centreline on the side of `lateral`, seg = sample index (pass it back as the hint).
 * @typedef {{s:number, lateral:number, halfWidth:number, wallLat:number, x:number, y:number,
 *   z:number, nx:number, ny:number, nz:number, tx:number, ty:number, tz:number,
 *   curvature:number, surface:number, seg:number, sector:number, inBounds:boolean}} TrackSample
 */

const WINDOW = 24; // samples walked from the hint before falling back to the grid
const CELL = 32; // m
const HINT_MARGIN = 4; // m beyond the wall at which a walked result is no longer trusted

/** @returns {TrackSample} */
export function createTrackSample() {
  return {
    s: 0,
    lateral: 0,
    halfWidth: 0,
    wallLat: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    tx: 0,
    ty: 0,
    tz: -1,
    curvature: 0,
    surface: Surface.ASPHALT,
    seg: 0,
    sector: 0,
    inBounds: true,
  };
}

export class TrackQuery {
  /** @param {import('./samples.js').Samples} samples @param {Float64Array} sectorStarts s, ascending */
  constructor(samples, sectorStarts) {
    this.samples = samples;
    this.length = samples.count * samples.step;
    this.sectorStarts = sectorStarts;
    this.minX = Math.min(...samples.x);
    this.minZ = Math.min(...samples.z);
    this.cols = Math.floor((Math.max(...samples.x) - this.minX) / CELL) + 1;
    this.rows = Math.floor((Math.max(...samples.z) - this.minZ) / CELL) + 1;
    /** Samples of cell c: `cellItems[cellStart[c] .. cellStart[c + 1]]`. */
    this.cellStart = new Int32Array(this.cols * this.rows + 1);
    this.cellItems = new Int32Array(samples.count);
    this.buildGrid();
  }

  buildGrid() {
    const { samples, cellStart, cellItems } = this;
    /** @type {number[][]} */
    const cells = Array.from({ length: this.cols * this.rows }, () => []);
    for (let i = 0; i < samples.count; i++) {
      const cx = Math.floor((samples.x[i] - this.minX) / CELL);
      const cz = Math.floor((samples.z[i] - this.minZ) / CELL);
      cells[cz * this.cols + cx].push(i);
    }
    let at = 0;
    cells.forEach((items, c) => {
      cellStart[c] = at;
      for (const i of items) cellItems[at++] = i;
    });
    cellStart[cells.length] = at;
  }

  /** Distance of a point ahead of the cross-section at sample i. @hot @param {number} i @param {number} x @param {number} z */
  ahead(i, x, z) {
    const { samples } = this;
    return (x - samples.x[i]) * samples.tx[i] + (z - samples.z[i]) * samples.tz[i];
  }

  /**
   * @hot @param {number} x @param {number} z
   * @param {number} _yHint reserved for crossovers (none on current maps)
   * @param {number} hintSeg previous `out.seg`, or -1 when unknown
   * @param {TrackSample} out
   */
  query(x, z, _yHint, hintSeg, out) {
    const n = this.samples.count;
    if (hintSeg >= 0 && hintSeg < n && this.walk(hintSeg, x, z, out)) return out;
    const near = this.nearestSample(x, z);
    this.project(this.ahead(near, x, z) >= 0 ? near : (near + n - 1) % n, x, z, out);
    return out;
  }

  /** Follows the centreline from the hint; false when the point is not in the window. @hot @param {number} i @param {number} x @param {number} z @param {TrackSample} out */
  walk(i, x, z, out) {
    const n = this.samples.count;
    for (let k = 0; k <= WINDOW; k++) {
      const next = i + 1 === n ? 0 : i + 1;
      if (this.ahead(i, x, z) < 0) i = i === 0 ? n - 1 : i - 1;
      else if (this.ahead(next, x, z) >= 0) i = next;
      else {
        this.project(i, x, z, out);
        return Math.abs(out.lateral) <= out.wallLat + HINT_MARGIN;
      }
    }
    return false;
  }

  /** Grid search in growing rings. @hot @param {number} x @param {number} z */
  nearestSample(x, z) {
    const cx = Math.floor((x - this.minX) / CELL);
    const cz = Math.floor((z - this.minZ) / CELL);
    const outside = Math.max(-cx, cx - this.cols + 1, -cz, cz - this.rows + 1, 0);
    const last = outside + Math.max(this.cols, this.rows);
    let best = 0;
    let bestD2 = Infinity;
    for (let ring = outside; ring <= last; ring++) {
      for (let r = Math.max(cz - ring, 0); r <= Math.min(cz + ring, this.rows - 1); r++) {
        const stride = r === cz - ring || r === cz + ring ? 1 : 2 * ring;
        for (let c = cx - ring; c <= cx + ring; c += stride) {
          if (c < 0 || c >= this.cols) continue;
          const i = this.nearestInCell(r * this.cols + c, x, z, bestD2);
          if (i < 0) continue;
          best = i;
          bestD2 = this.distance2(i, x, z);
        }
      }
      // Anything in the next ring is at least `ring * CELL` away.
      if (bestD2 <= ring * CELL * ring * CELL) break;
    }
    return best;
  }

  /** @hot @param {number} i @param {number} x @param {number} z */
  distance2(i, x, z) {
    const dx = x - this.samples.x[i];
    const dz = z - this.samples.z[i];
    return dx * dx + dz * dz;
  }

  /** @hot @param {number} cell @param {number} x @param {number} z @param {number} limit squared distance to beat */
  nearestInCell(cell, x, z, limit) {
    let best = -1;
    for (let k = this.cellStart[cell]; k < this.cellStart[cell + 1]; k++) {
      const d2 = this.distance2(this.cellItems[k], x, z);
      if (d2 >= limit) continue;
      limit = d2;
      best = this.cellItems[k];
    }
    return best;
  }

  /** Projects between samples i and i+1; blended tangents make it seamless. @hot @param {number} i @param {number} x @param {number} z @param {TrackSample} out */
  project(i, x, z, out) {
    const d = this.samples;
    const j = i + 1 === d.count ? 0 : i + 1;
    const d0 = this.ahead(i, x, z);
    const d1 = this.ahead(j, x, z);
    const u = d0 > d1 ? clamp01(d0 / (d0 - d1)) : 0;
    const cx = d.x[i] + (d.x[j] - d.x[i]) * u;
    const cz = d.z[i] + (d.z[j] - d.z[i]) * u;
    const tx = d.tx[i] + (d.tx[j] - d.tx[i]) * u;
    const tz = d.tz[i] + (d.tz[j] - d.tz[i]) * u;
    const lateral = ((x - cx) * tz - (z - cz) * tx) / Math.sqrt(tx * tx + tz * tz);
    this.fill(i, u, lateral, out);
  }

  /** Writes every field for a point between samples i and i+1. @hot @param {number} i @param {number} u 0..1 @param {number} lateral @param {TrackSample} out */
  fill(i, u, lateral, out) {
    const d = this.samples;
    const j = i + 1 === d.count ? 0 : i + 1;
    const v = 1 - u;
    const hx = d.tx[i] * v + d.tx[j] * u;
    const hz = d.tz[i] * v + d.tz[j] * u;
    const inv = 1 / Math.sqrt(hx * hx + hz * hz);
    const tx = hx * inv;
    const tz = hz * inv;
    const grade = d.grade[i] * v + d.grade[j] * u;
    const slope = d.slope[i] * v + d.slope[j] * u;
    const wall = d.wall[lateral >= 0 ? 0 : 1];
    // left = (tz, -tx); the surface rises by `grade` along t and by `slope` along left
    const gx = grade * tx + slope * tz;
    const gz = grade * tz - slope * tx;
    const ny = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const ty = 1 / Math.sqrt(1 + grade * grade);
    out.s = (i + u) * d.step;
    if (out.s >= this.length) out.s -= this.length;
    out.lateral = lateral;
    out.halfWidth = d.halfWidth;
    out.wallLat = wall[i] * v + wall[j] * u;
    out.x = d.x[i] * v + d.x[j] * u + tz * lateral;
    out.y = d.y[i] * v + d.y[j] * u + slope * lateral;
    out.z = d.z[i] * v + d.z[j] * u - tx * lateral;
    out.nx = -gx * ny;
    out.ny = ny;
    out.nz = -gz * ny;
    out.tx = tx * ty;
    out.ty = grade * ty;
    out.tz = tz * ty;
    out.curvature = d.curvature[i] * v + d.curvature[j] * u;
    out.surface = surfaceAt(d, u < 0.5 ? i : j, lateral, out.wallLat);
    out.seg = i;
    out.sector = this.sectorOf(out.s);
    out.inBounds = out.surface !== Surface.OUT;
  }

  /** Surface point at (s, lateral); s wraps around. @hot @param {number} s @param {TrackSample} out @param {number} [lateral] */
  sampleAt(s, out, lateral = 0) {
    const f = (s - Math.floor(s / this.length) * this.length) / this.samples.step;
    const i = Math.min(Math.floor(f), this.samples.count - 1);
    this.fill(i, f - i, lateral, out);
    return out;
  }

  /** Timing sector; sector 0 begins at the start line. @hot @param {number} s */
  sectorOf(s) {
    const starts = this.sectorStarts;
    for (let k = starts.length - 1; k >= 0; k--) if (s >= starts[k]) return k;
    return starts.length - 1;
  }
}

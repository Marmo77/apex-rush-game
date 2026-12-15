// @ts-check
// Minimum-curvature line as lateral offsets per sample, relaxed coarse to fine.
import { clamp } from '../../core/math.js';
import { blurLoop } from './samples.js';

const EDGE_MARGIN = 1.6; // m kept between the line and the asphalt edge
const STRIDES = [32, 16, 8, 4, 2];
const PASSES = 150;

/** @param {import('./samples.js').Samples} d @returns {Float64Array} */
export function buildRacingLine(d) {
  const n = d.count;
  const offset = new Float64Array(n);
  const limit = d.halfWidth - EDGE_MARGIN;
  const x = d.x.slice();
  const z = d.z.slice();
  for (const k of STRIDES) {
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < n; i++) {
        const a = (i + n - k) % n;
        const b = (i + k) % n;
        const aa = (a + n - k) % n;
        const bb = (b + k) % n;
        // Zero fourth difference = local minimum of the sum of squared second differences.
        const px = (4 * (x[a] + x[b]) - x[aa] - x[bb]) / 6;
        const pz = (4 * (z[a] + z[b]) - z[aa] - z[bb]) / 6;
        const lateral = (px - d.x[i]) * d.tz[i] - (pz - d.z[i]) * d.tx[i];
        offset[i] = clamp(lateral, -limit, limit);
        x[i] = d.x[i] + d.tz[i] * offset[i];
        z[i] = d.z[i] - d.tx[i] * offset[i];
      }
    }
  }
  blurLoop(offset, 2);
  return offset;
}

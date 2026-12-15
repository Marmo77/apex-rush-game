// @ts-check
import { Surface } from '../../core/enums.js';

/**
 * Surface under a point of the cross profile: road -> kerb -> inner runoff -> outer runoff -> boundary.
 * @hot @param {import('./samples.js').Samples} samples @param {number} i sample index
 * @param {number} lateral + = left @param {number} wallLat wall distance on that side
 */
export function surfaceAt(samples, i, lateral, wallLat) {
  const side = lateral >= 0 ? 0 : 1;
  const a = Math.abs(lateral);
  if (a > wallLat) return Surface.OUT;
  if (a <= samples.halfWidth) return samples.road;
  if (a <= samples.kerbEdge[side][i]) return Surface.KERB;
  return a <= samples.runoffEdge[side][i] ? samples.runoff[side][i] : samples.outer[side][i];
}

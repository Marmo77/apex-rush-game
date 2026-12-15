// @ts-check
// Track spec (JSON) -> runtime track. Pipeline order is fixed.
import { clamp } from '../../core/math.js';
import { solveSegments } from './closure.js';
import { buildMarkers } from './markers.js';
import { TrackQuery } from './query.js';
import { buildRacingLine } from './racing-line.js';
import { buildSamples } from './samples.js';

/** Compiled track: queries (inherited) plus markers and the racing line. */
export class Track extends TrackQuery {
  /** @param {any} spec parsed `data/track_*.spec.json` */
  constructor(spec) {
    const solved = solveSegments(spec);
    const samples = buildSamples(solved, spec);
    const markers = buildMarkers(spec, solved.segments, solved.length);
    super(samples, markers.sectorStarts);
    /** @type {string} */
    this.name = spec.name;
    this.segments = solved.segments;
    this.residual = solved.residual;
    /** @type {number} */
    this.startLineS = spec.startLineS;
    this.markers = markers;
    /** Gate positions in driving order, first = start line. */
    this.checkpoints = markers.checkpoints;
    this.line = buildRacingLine(samples);
  }

  /** Lateral position of the racing line. @hot @param {number} s @param {number} [laneOffset] */
  racingLine(s, laneOffset = 0) {
    const { count, step, halfWidth } = this.samples;
    const f = (s - Math.floor(s / this.length) * this.length) / step;
    const i = Math.min(Math.floor(f), count - 1);
    const a = this.line[i];
    const b = this.line[i + 1 === count ? 0 : i + 1];
    return clamp(a + (b - a) * (f - i) + laneOffset, -halfWidth, halfWidth);
  }
}

/** @param {any} spec */
export const compileTrack = (spec) => new Track(spec);

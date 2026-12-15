// Physics freeze. A failure here means frozen physics changed.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import spec from '../../data/track_ardenne.spec.json' with { type: 'json' };
import { mergeTuning, tuning } from '../../src/core/config.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { driveLaps } from '../../tools/ghost_laps.mjs';

const FROZEN_HASH = 'a863a5f8b0b5485f';

describe('physics freeze', () => {
  it('keeps the frozen constants', () => {
    const { kart, drift, boost, surfaces, walls } = tuning;
    const text = JSON.stringify({ kart, drift, boost, surfaces, walls });
    expect(tuning.frozen).toBe(true);
    expect(createHash('sha256').update(text).digest('hex').slice(0, 16)).toBe(FROZEN_HASH);
  });

  it('laps within the target window, five times in a row', () => {
    const { laps, wallHits, offroadS } = driveLaps(compileTrack(spec), 5);
    const [lo, hi] = spec.limits.targetLapSeconds;
    expect(laps.length).toBe(5);
    expect(Math.min(...laps)).toBeGreaterThanOrEqual(lo);
    expect(Math.max(...laps)).toBeLessThanOrEqual(hi);
    expect(Math.max(...laps) - Math.min(...laps)).toBeLessThanOrEqual(2);
    expect(wallHits).toBe(0);
    expect(offroadS).toBe(0);
  });
});

describe('hot reload', () => {
  it('merges values in place so that references stay valid', () => {
    const target = { a: { x: 1, list: [1, 2] } };
    const { a } = target;
    mergeTuning(target, { a: { x: 5, list: [3, 4] }, b: 2 });
    expect(a).toEqual({ x: 5, list: [3, 4] });
    expect(target.b).toBe(2);
  });
});

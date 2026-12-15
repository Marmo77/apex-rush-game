import { describe, expect, it } from 'vitest';
import spec from '../../data/track_ardenne.spec.json' with { type: 'json' };
import { Surface } from '../../src/core/enums.js';
import { Rng } from '../../src/core/rng.js';
import { createTrackSample } from '../../src/sim/track/query.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { validateTrack } from '../../tools/validate_track.mjs';

const track = compileTrack(spec);
const { samples } = track;
const hairpin = track.segments[1];
const apexS = hairpin.s0 + hairpin.length / 2;
const clone = () => structuredClone(spec);

/** Random point inside the walls. */
function randomSpot(rng, out) {
  const s = rng.range(0, track.length);
  const left = track.sampleAt(s, out, 1).wallLat;
  const right = track.sampleAt(s, out, -1).wallLat;
  return track.sampleAt(s, out, rng.range(-right, left) * 0.99);
}

/** Independent oracle: nearest point of a densely resampled centreline. */
function bruteForce(x, z) {
  const p = createTrackSample();
  let best = { d: Infinity, s: 0 };
  const scan = (from, to, step) => {
    for (let s = from; s < to; s += step) {
      track.sampleAt(s, p);
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < best.d) best = { d, s };
    }
  };
  scan(0, track.length, 4);
  scan(best.s - 5, best.s + 5, 0.05);
  return best;
}

const loopDelta = (a, b) => {
  const d = Math.abs(a - b) % track.length;
  return Math.min(d, track.length - d);
};

describe('compiler', () => {
  it('matches the Python reference', () => {
    expect(track.residual).toBeLessThan(0.01);
    expect(Math.round(track.length)).toBe(2705);
    const free = track.segments.find((g) => g.id === 'stavelot_sweep');
    expect((free.turn * 180) / Math.PI).toBeCloseTo(-120, 6);
  });

  it('closes the loop in position and height', () => {
    const n = samples.count - 1;
    const gap = Math.hypot(samples.x[n] - samples.x[0], samples.z[n] - samples.z[0]);
    expect(gap).toBeCloseTo(samples.step, 2);
    expect(Math.abs(samples.y[n] - samples.y[0])).toBeLessThan(0.05);
  });

  it('has no vertical kinks', () => {
    const { y, count } = samples;
    for (let i = 0; i < count; i++) {
      const bend = y[(i + 1) % count] - 2 * y[i] + y[(i + count - 1) % count];
      expect(Math.abs(bend)).toBeLessThan(0.15);
    }
  });

  it('names the broken segment', () => {
    const broken = clone();
    delete broken.segments[1].radius;
    expect(() => compileTrack(broken)).toThrow(/alpha_hairpin.*radius/);
  });
});

describe('query', () => {
  it('agrees with brute force on 10^4 points and inverts sampleAt', () => {
    const rng = new Rng(1);
    const p = createTrackSample();
    const worst = { s: 0, lateral: 0, point: 0 };
    for (let i = 0; i < 10000; i++) {
      const { x, z } = randomSpot(rng, p);
      track.query(x, z, 0, -1, p);
      const oracle = bruteForce(x, z);
      worst.point = Math.max(worst.point, Math.hypot(p.x - x, p.z - z));
      worst.s = Math.max(worst.s, loopDelta(p.s, oracle.s));
      worst.lateral = Math.max(worst.lateral, Math.abs(Math.abs(p.lateral) - oracle.d));
    }
    expect(worst.s).toBeLessThan(0.5);
    expect(worst.lateral).toBeLessThan(0.1);
    expect(worst.point).toBeLessThan(0.05);
  }, 60000);

  it('gives the same answer from a nearby hint, a wrong hint and the grid', () => {
    const rng = new Rng(2);
    const p = createTrackSample();
    const q = createTrackSample();
    const n = samples.count;
    let worst = 0;
    for (let i = 0; i < 10000; i++) {
      const { x, z } = randomSpot(rng, p);
      track.query(x, z, 0, -1, p);
      track.query(x, z, 0, (p.seg + rng.int(41) - 20 + n) % n, q);
      worst = Math.max(worst, loopDelta(q.s, p.s));
      track.query(x, z, 0, rng.int(n), q);
      worst = Math.max(worst, loopDelta(q.s, p.s));
    }
    expect(worst).toBeLessThan(0.05);
  });

  it('survives points far outside the map', () => {
    const p = createTrackSample();
    track.query(-200, 100, 0, 5, p);
    expect(Number.isFinite(p.s + p.lateral + p.y)).toBe(true);
    track.query(1e4, 1e4, 0, 5, p);
    expect(Number.isFinite(p.s + p.lateral + p.y)).toBe(true);
    expect(p.surface).toBe(Surface.OUT);
    expect(p.inBounds).toBe(false);
  });

  it('uses left = positive and raises the outside of banked corners', () => {
    const p = createTrackSample();
    track.sampleAt(100, p, 5); // heading +X, so left is -Z
    expect(p.z).toBeCloseTo(-5, 3);
    expect(track.sampleAt(apexS, p).curvature).toBeCloseTo(-1 / 25, 6);
    const outside = track.sampleAt(apexS, p, 8).y;
    expect(outside).toBeGreaterThan(track.sampleAt(apexS, p, -8).y + 1);
  });

  it('returns the cross profile surfaces', () => {
    const p = createTrackSample();
    const at = (lateral) => track.sampleAt(apexS, p, lateral).surface;
    expect([0, -8.5, -11, 11, -20].map(at)).toEqual([
      Surface.ASPHALT,
      Surface.KERB,
      Surface.GRASS,
      Surface.GRAVEL,
      Surface.OUT,
    ]);
  });

  it('takes under 1 us on average', () => {
    const p = createTrackSample();
    const count = 6000;
    const path = new Float64Array(2 * count);
    for (let i = 0; i < count; i++) {
      track.sampleAt(i * 0.4, p, 5 * Math.sin(i / 100));
      path[2 * i] = p.x;
      path[2 * i + 1] = p.z;
    }
    // Fastest of many short slices: other test workers must not distort the result.
    let us = Infinity;
    for (let run = 0; run < 50; run++) {
      const start = performance.now();
      for (let k = 0; k < 20000; k++) {
        const i = k % count;
        track.query(path[2 * i], path[2 * i + 1], 0, p.seg, p);
      }
      us = Math.min(us, (performance.now() - start) / 20);
    }
    console.log(`query: ${us.toFixed(3)} us`);
    expect(us).toBeLessThan(1);
  });
});

describe('racing line', () => {
  it('stays on the asphalt and cuts the hairpin apex', () => {
    for (let s = 0; s < track.length; s += 3) {
      expect(Math.abs(track.racingLine(s))).toBeLessThanOrEqual(samples.halfWidth - 1.5);
    }
    expect(track.racingLine(apexS)).toBeLessThan(-4);
  });
});

describe('validator', () => {
  it('accepts the shipped track', () => {
    expect(validateTrack(spec).checks.filter((c) => !c.ok)).toEqual([]);
  });

  it('rejects broken tracks', () => {
    const tight = clone();
    tight.limits.minCenterlineRadius = 30;
    const offRoad = clone();
    offRoad.markers.boostPads[0].lateral = 12;
    const steep = clone();
    steep.segments[4].dy = 20;
    for (const bad of [tight, offRoad, steep]) expect(validateTrack(bad).ok).toBe(false);
  });
});

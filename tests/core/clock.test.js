import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../src/core/clock.js';
import { STEP } from '../../src/core/constants.js';
import spec from '../../data/track_ardenne.spec.json' with { type: 'json' };
import { EventQueue } from '../../src/core/events.js';
import { createSnapshot } from '../../src/sim/snapshot.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { World } from '../../src/sim/world.js';
import { tuning } from '../../src/core/config.js';

const track = compileTrack(spec);

/** One kart at full throttle. */
function createWorld() {
  const world = new World(track, new EventQueue());
  world.inputs[0].throttle = 1;
  return world;
}

/** Runs `seconds` of frames and returns steps executed. */
function run(clock, hz, seconds, onStep = () => {}) {
  let total = 0;
  for (let i = 0; i < hz * seconds; i++) {
    const steps = clock.advance(1 / hz);
    for (let s = 0; s < steps; s++) onStep();
    total += steps;
    expect(clock.alpha).toBeGreaterThanOrEqual(0);
    expect(clock.alpha).toBeLessThan(1);
  }
  return total;
}

describe('FixedClock', () => {
  it.each([30, 60, 75, 120, 144, 240])('runs 120 steps/s (±1) at %i Hz', (hz) => {
    const clock = new FixedClock();
    for (let second = 0; second < 5; second++) {
      expect(Math.abs(run(clock, hz, 1) - 120)).toBeLessThanOrEqual(1);
    }
    expect(clock.lostTime).toBe(0);
  });

  it('does not drift over 60 s', () => {
    for (const hz of [30, 60, 144]) {
      expect(Math.abs(run(new FixedClock(), hz, 60) - 7200)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the pace under jittery frame times', () => {
    const clock = new FixedClock();
    let time = 0;
    let steps = 0;
    for (let i = 0; i < 6000; i++) {
      const dt = 0.0167 + 0.008 * Math.sin(i * 1.7);
      time += dt;
      steps += clock.advance(dt);
    }
    expect(Math.abs(steps - time / STEP)).toBeLessThanOrEqual(1.01);
  });

  it('produces the same simulation regardless of frame rate', () => {
    const positions = [30, 60, 144].map((hz) => {
      const world = createWorld();
      const clock = new FixedClock();
      while (world.steps < 600) {
        const n = clock.advance(1 / hz);
        for (let i = 0; i < n && world.steps < 600; i++) world.step();
      }
      return world.karts[0].x;
    });
    expect(positions[1]).toBe(positions[0]);
    expect(positions[2]).toBe(positions[0]);
  });

  it('caps steps after a long stall and drops the backlog', () => {
    const clock = new FixedClock();
    expect(clock.advance(5)).toBe(6);
    expect(clock.alpha).toBe(0);
    expect(clock.lostTime).toBeGreaterThan(0);
    expect(clock.advance(1 / 60)).toBe(2);
  });

  it('ignores negative and NaN frame times', () => {
    const clock = new FixedClock();
    expect(clock.advance(-1)).toBe(0);
    expect(clock.advance(NaN)).toBe(0);
    expect(clock.alpha).toBe(0);
  });
});

describe('interpolated view', () => {
  it('moves evenly at 144 Hz although steps are uneven', () => {
    const world = createWorld();
    const clock = new FixedClock();
    const snapshot = createSnapshot(1, world.events);
    world.karts[0].vx = tuning.kart.topSpeed; // the grid faces +X
    const xs = [];
    for (let i = 0; i < 60; i++) {
      const n = clock.advance(1 / 144);
      for (let s = 0; s < n; s++) world.step();
      world.fillSnapshot(snapshot, clock.alpha);
      xs.push(snapshot.karts[0].x);
    }
    for (let i = 4; i < xs.length; i++) {
      expect(xs[i] - xs[i - 1]).toBeCloseTo(tuning.kart.topSpeed / 144, 3);
    }
  });
});

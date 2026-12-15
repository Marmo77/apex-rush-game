import { describe, expect, it } from 'vitest';
import spec from '../../data/track_farm_island.spec.json' with { type: 'json' };
import { tuning } from '../../src/core/config.js';
import { EventType, Surface } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { Course, crossing, hitKart, useNitro } from '../../src/sim/course/course.js';
import { placeKart } from '../../src/sim/kart/kart-physics.js';
import { createTrackSample } from '../../src/sim/track/query.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { World } from '../../src/sim/world.js';
import { driveLaps } from '../../tools/ghost_laps.mjs';
import { validateTrack } from '../../tools/validate_track.mjs';

const track = compileTrack(spec);
const STEP = 1 / 120;

function setup() {
  const events = new EventQueue();
  const world = new World(track, events);
  const course = new Course(track, events, 1);
  const [k] = world.karts;
  const put = (s, lateral, speed) => {
    placeKart(k, track, s, lateral);
    k.vx = -Math.sin(k.yaw) * speed;
    k.vz = -Math.cos(k.yaw) * speed;
  };
  const types = () => Array.from({ length: events.count }, (_, i) => events.at(i).type);
  return { events, world, course, k, put, types };
}

describe('Clover Isle', () => {
  it('passes the validator and laps in the target window without leaving the road', () => {
    expect(validateTrack(spec).checks.filter((c) => !c.ok)).toEqual([]);
    const { laps, wallHits, offroadS } = driveLaps(track, 2);
    const [lo, hi] = spec.limits.targetLapSeconds;
    for (const lap of laps) expect(lap > lo && lap < hi).toBe(true);
    expect(wallHits + offroadS).toBe(0);
  });

  it('has a dirt road with two run-off bands', () => {
    const g = track.segments.find((item) => item.id === 'barn_turn');
    const p = createTrackSample();
    const at = (lateral) => track.sampleAt(g.s0 + g.length / 2, p, lateral).surface;
    expect(at(0)).toBe(Surface.DIRT);
    expect(at(9)).toBe(Surface.MUD);
    expect(at(17)).toBe(Surface.GRASS);
    expect(at(-9)).toBe(Surface.GRASS);
    expect(at(60)).toBe(Surface.OUT);
  });
});

describe('course', () => {
  it('moves crossing animals smoothly there and back', () => {
    expect([crossing(0), crossing(0.4), crossing(0.95)]).toEqual([0, 1, 0]);
    for (let t = 0; t < 1; t += 0.001) {
      expect(Math.abs(crossing(t + 0.001) - crossing(t))).toBeLessThan(0.01);
    }
  });

  it('boosts once per gate pass', () => {
    const { course, world, put, types, k } = setup();
    const [gate] = track.markers.gates;
    put(gate.s + 0.5, gate.lateral, 25);
    course.step(world.karts, 0, STEP);
    course.step(world.karts, 0, STEP);
    expect(types().filter((t) => t === EventType.GATE)).toHaveLength(1);
    expect(k.boostT).toBeGreaterThan(1);
    put(gate.s + 0.5, gate.lateral + 5, 25);
    course.step(world.karts, 0, STEP);
    expect(k.boostT).toBe(0);
  });

  it('fills the nitro from pickups, which come back, and burns it at once', () => {
    const { course, world, put, k, events } = setup();
    const i = track.markers.pickups.findIndex((p) => p.kind === 'churn');
    const p = track.markers.pickups[i];
    put(p.s, p.lateral, 20);
    course.step(world.karts, 0, STEP);
    course.step(world.karts, 0, STEP);
    expect(k.nitro).toBeCloseTo(tuning.pickups.churnCharge);
    put(p.s + 30, 0, 20);
    for (let n = 0; n < 5.1 * 120; n++) course.step(world.karts, 0, STEP);
    expect(course.pickupT[i]).toBe(0);
    useNitro(k, events);
    expect(k.nitro).toBe(0);
    expect(k.boostT).toBeCloseTo(tuning.nitro.fullDuration / 2);
  });

  it('turns a hit into a spin, a 2 s slowdown and 5 s as a ghost', () => {
    const { course, world, put, k, types } = setup();
    const i = track.markers.obstacles.findIndex((o) => o.kind === 'bale');
    const o = track.markers.obstacles[i];
    put(o.s, o.lateral, 30);
    course.step(world.karts, 0, STEP);
    expect(types()).toContain(EventType.OBSTACLE_HIT);
    expect(Math.hypot(k.vx, k.vz)).toBeCloseTo(30 * tuning.obstacles.speedKeep);
    expect([k.slowT, k.invulnT]).toEqual([2, 5]);
    const hits = types().length;
    course.step(world.karts, 0, STEP); // still inside the bale: a ghost passes through
    expect(types()).toHaveLength(hits);
  });

  it('caps the speed while slowed down and recovers afterwards', () => {
    const { world, course, k, events, put } = setup();
    put(track.startLineS, 0, 30);
    hitKart(k, events);
    world.inputs[0].throttle = 1;
    let atTwo = 0;
    for (let n = 1; n <= 3.5 * 120; n++) {
      world.step();
      course.step(world.karts, 0, STEP);
      if (n === 1.9 * 120) atTwo = Math.hypot(k.vx, k.vz);
    }
    expect(atTwo).toBeLessThan(20);
    expect(Math.hypot(k.vx, k.vz)).toBeGreaterThan(24);
  });
});

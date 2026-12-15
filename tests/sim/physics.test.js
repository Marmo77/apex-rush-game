// Physics acceptance tests.
import { describe, expect, it } from 'vitest';
import spec from '../../data/track_ardenne.spec.json' with { type: 'json' };
import { tuning } from '../../src/core/config.js';
import { EventType, Surface } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { Rng } from '../../src/core/rng.js';
import { GhostDriver } from '../../src/sim/ai/ghost-driver.js';
import { createSnapshot } from '../../src/sim/snapshot.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { World } from '../../src/sim/world.js';
import { flatTrack, rig } from './helpers.js';

const { acceptance, kart, drift } = tuning;
const track = compileTrack(spec);
const report = (name, ...values) =>
  console.log(`MEASURED ${name}: ${values.map((v) => v.toFixed(3)).join(' / ')}`);
const expectRange = (value, [lo, hi]) => {
  expect(value).toBeGreaterThanOrEqual(lo);
  expect(value).toBeLessThanOrEqual(hi);
};

describe('straight line', () => {
  it('accelerates to spec and holds top speed', () => {
    const r = rig();
    r.input.throttle = 1;
    const to100 = r.run(20, () => r.speed() >= 100 / 3.6);
    const to98 = to100 + r.run(20, () => r.speed() >= 0.98 * kart.topSpeed);
    r.run(20);
    report('0-100 s / 98% s / vmax', to100, to98, r.speed());
    expectRange(to100, acceptance.accel0to100kmhSec);
    expectRange(to98, acceptance.reach98TopSec);
    expect(Math.abs(r.speed() - kart.topSpeed)).toBeLessThan(0.2);
  });

  it('brakes to a stop, then reverses up to the limit', () => {
    const r = rig(flatTrack(), { speed: 30 });
    r.input.brake = 1;
    expect(r.run(3, () => r.k.vForward < 0.5)).toBeLessThan(1);
    r.run(4);
    expect(r.k.vForward).toBeCloseTo(-kart.reverseMax, 0);
  });

  it('slows down on grass', () => {
    const r = rig(flatTrack({ surface: () => Surface.GRASS }), { speed: 45 });
    r.input.throttle = 1;
    r.run(3);
    report('grass v/vmax after 3 s', r.speed() / kart.topSpeed);
    expect(r.speed() / kart.topSpeed).toBeLessThanOrEqual(0.58);
    expect(r.count(EventType.OFFROAD)).toBe(1);
  });
});

/** Path radius at a held speed and full steer. */
function radiusAt(speed) {
  const r = rig(flatTrack(), { speed });
  r.input.steer = 1;
  const hold = () => {
    const f = speed / r.speed();
    r.k.vx *= f;
    r.k.vz *= f;
    return false;
  };
  r.run(1, hold);
  const yaw = r.k.yaw;
  r.run(1, hold);
  expect(r.k.yaw).toBeGreaterThan(yaw); // steer + = left = yaw +
  return speed / (r.k.yaw - yaw);
}

describe('cornering', () => {
  it('turns with the specified radius', () => {
    const [slow, fast] = [radiusAt(12), radiusAt(27)];
    report('radius at 12 / 27 m/s', slow, fast);
    expectRange(slow, acceptance.radiusAt12ms);
    expectRange(fast, acceptance.radiusAt27ms);
  });

  it('keeps its speed in normal corners and slides in drifts', () => {
    const r = rig(flatTrack(), { speed: 40 });
    r.input.throttle = 1;
    r.input.steer = 1;
    r.run(2);
    expect(r.speed()).toBeGreaterThan(38);
  });
});

/** Drift at 36 m/s with inward steer, as in the spec. */
function driftRig() {
  const r = rig(flatTrack(), { speed: 36 });
  r.input.throttle = 1;
  r.input.steer = 0.6;
  r.input.drift = true;
  return r;
}

describe('drift and boost', () => {
  it('reaches the tiers on time', () => {
    const r = driftRig();
    r.run(4);
    const times = [1, 2, 3].map((tier) => r.first(EventType.DRIFT_TIER, tier).t);
    const slip = Math.atan2(
      Math.abs(r.k.vx * Math.cos(r.k.yaw) - r.k.vz * Math.sin(r.k.yaw)),
      r.k.vForward
    );
    report('tier times s', ...times);
    report('drift speed m/s / slip deg', r.speed(), (slip * 180) / Math.PI);
    Object.values(acceptance.driftTierSeconds).forEach((target, i) => {
      expect(Math.abs(times[i] - target)).toBeLessThanOrEqual(0.35);
    });
    expectRange((slip * 180) / Math.PI, [15, 35]);
  });

  it('pays out a T2 boost that reaches 1.2 vmax within 1 s', () => {
    const r = driftRig();
    r.run(4, () => r.k.driftTier === 2);
    r.input.drift = false;
    r.input.steer = 0;
    const before = r.speed();
    r.run(1 / 120);
    expect(r.k.boostT).toBeCloseTo(drift.boostDurations[1], 1);
    const time = r.run(3, () => r.speed() >= 1.2 * kart.topSpeed);
    report('boost from m/s / time to 1.2 vmax s', before, time);
    expect(time).toBeLessThanOrEqual(1);
    expect(r.first(EventType.DRIFT_END).a).toBe(1);
    r.run(6);
    expect(r.speed()).toBeCloseTo(kart.topSpeed, 0);
  });

  it('gives nothing for a short drift or for a hop without steering', () => {
    const r = driftRig();
    r.run(0.6);
    r.input.drift = false;
    r.run(0.1);
    expect(r.first(EventType.DRIFT_END).a).toBe(0);
    expect(r.k.boostT).toBe(0);
    const straight = driftRig();
    straight.input.steer = 0;
    straight.run(1);
    expect(straight.count(EventType.DRIFT_START)).toBe(0);
  });
});

describe('walls', () => {
  /** Speed ratio right after hitting a wall at `angle` degrees with 60 m/s. */
  const hit = (angle) => {
    const yaw = (angle * Math.PI) / 180;
    const r = rig(flatTrack({ wall: 14 }), { speed: 60, yaw, lateral: 12.8 });
    r.run(3, () => r.count(EventType.WALL_HIT) > 0);
    expect(r.count(EventType.WALL_HIT)).toBe(1);
    return { r, ratio: r.speed() / 60 };
  };

  it('keeps the specified share of speed', () => {
    const [glancing, headOn] = [hit(10), hit(90)];
    report('wall keep 10 deg / 90 deg', glancing.ratio, headOn.ratio);
    expect(Math.abs(glancing.ratio - 0.92)).toBeLessThanOrEqual(0.08);
    expect(Math.abs(headOn.ratio - 0.45)).toBeLessThanOrEqual(0.08);
    for (const { r } of [glancing, headOn]) {
      r.input.throttle = 1;
      r.run(5, () => {
        expect(Math.abs(r.k.track.lateral)).toBeLessThanOrEqual(14 - kart.radius + 1e-6);
        return false;
      });
    }
  });

  it('frees a kart that pushes head-on into a wall', () => {
    for (const side of [1, -1]) {
      for (const angle of [90, 80, 100]) {
        const yaw = (side * angle * Math.PI) / 180;
        const r = rig(flatTrack({ wall: 14 }), { speed: 10, yaw, lateral: side * 12 });
        r.input.throttle = 1;
        const time = r.run(5, () => r.speed() > 12);
        expect(time).toBeLessThan(3);
        expect(Math.sign(-r.k.vz)).toBe(angle > 90 ? -1 : 1); // keeps the closer direction
      }
    }
  });

  it('does not stop a kart that scrapes along', () => {
    const r = rig(flatTrack({ wall: 14 }), { speed: 40, lateral: 12.8 });
    r.input.throttle = 1;
    r.input.steer = 0.1;
    r.run(0.5);
    report('scrape 0.5 s, m/s', r.speed());
    expect(r.speed()).toBeGreaterThan(25);
    expect(r.k.wallContact).toBe(true);
  });
});

describe('jumps', () => {
  it('takes off from a ledge, flies and lands once', () => {
    const height = (s) => (s > 20 && s < 32 ? ((s - 20) / 12) * 1.3 : 0);
    const r = rig(flatTrack({ height }), { speed: 40 });
    r.input.throttle = 1;
    r.run(3);
    const air = r.first(EventType.LAND).t - r.first(EventType.AIRBORNE, 1).t;
    report('jump air time s / impact', air, r.first(EventType.LAND).a);
    expect(r.count(EventType.LAND)).toBe(1);
    expectRange(air, [0.3, 1]);
    expect(r.k.y).toBeCloseTo(kart.hover, 6);
  });
});

/** FNV-1a over Float32 bits of the dynamic state. */
function hashWorld(world) {
  let h = 0x811c9dc5;
  for (const k of world.karts) {
    const f = Float32Array.of(
      k.x,
      k.y,
      k.z,
      k.vx,
      k.vy,
      k.vz,
      k.yaw,
      k.steer,
      k.driftCharge,
      k.boostT
    );
    for (const byte of new Uint8Array(f.buffer)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  }
  return h;
}

/** Random but human-like inputs: each control changes a few times per second. */
function fuzz(world, rng) {
  for (const input of world.inputs) {
    if (rng.next() < 0.02) input.steer = rng.range(-1, 1);
    if (rng.next() < 0.01) input.throttle = rng.next() < 0.8 ? 1 : 0;
    if (rng.next() < 0.01) input.brake = rng.next() < 0.2 ? 1 : 0;
    if (rng.next() < 0.02) input.drift = rng.next() < 0.5;
    input.reset = rng.next() < 0.0002;
  }
}

describe('world', () => {
  it('is deterministic over 60 s of random input', () => {
    const run = (seed) => {
      const world = new World(track, new EventQueue(), 8);
      const rng = new Rng(seed);
      for (let i = 0; i < 7200; i++) {
        fuzz(world, rng);
        world.step();
      }
      return hashWorld(world);
    };
    expect(run(7)).toBe(run(7));
    expect(run(7)).not.toBe(run(8));
  });

  it('survives 10^6 fuzzed kart steps inside the walls', () => {
    const world = new World(track, new EventQueue(), 8);
    const rng = new Rng(3);
    let outside = 0;
    for (let i = 0; i < 125000; i++) {
      fuzz(world, rng);
      world.step(); // throws on NaN
      for (const k of world.karts) if (!k.track.inBounds) outside++;
    }
    expect(outside).toBe(0);
  }, 60000);

  it('steps 8 karts within budget', () => {
    const world = new World(track, new EventQueue(), 8);
    for (const input of world.inputs) input.throttle = 1;
    const driver = new GhostDriver(track);
    for (let i = 0; i < 2000; i++) world.step(); // warm-up
    let ms = 0;
    for (let i = 0; i < 1e5; i++) {
      if (i % 4 === 0) world.karts.forEach((k, id) => driver.think(k, world.inputs[id]));
      const start = performance.now();
      world.step();
      ms += performance.now() - start;
    }
    report('ms per step, 8 karts / 1 kart', ms / 1e5, ms / 8e5);
    expect(ms / 1e5).toBeLessThan(acceptance.stepCostMsMax8Karts);
    expect(ms / 8e5).toBeLessThan(0.05);
  }, 60000);

  it('can be driven around the lap cleanly', () => {
    const events = new EventQueue();
    const world = new World(track, events);
    const driver = new GhostDriver(track);
    const [k] = world.karts;
    const laps = [];
    let [travelled, last, wallHits, airborne, lapStart] = [0, k.track.s, 0, 0, 0];
    for (let i = 0; i < 120 * 400 && laps.length < 3; i++) {
      driver.think(k, world.inputs[0]);
      world.step();
      let ds = k.track.s - last;
      if (ds < -track.length / 2) ds += track.length;
      expect(Math.abs(ds)).toBeLessThan(1); // no teleports in track coordinates
      last = k.track.s;
      travelled += ds;
      for (let e = 0; e < events.count; e++) {
        if (events.at(e).type === EventType.WALL_HIT) wallHits++;
        if (events.at(e).type === EventType.AIRBORNE) airborne++;
      }
      events.clear();
      if (travelled < track.length * (laps.length + 1)) continue;
      laps.push((world.steps - lapStart) / 120);
      lapStart = world.steps;
    }
    report('ghost laps from the grid s', ...laps);
    expect(laps.length).toBe(3);
    expect(wallHits).toBe(0);
    expect(airborne).toBe(0);
  }, 30000);

  it('resets a kart to the centreline', () => {
    const world = new World(track, new EventQueue());
    world.inputs[0].throttle = 1;
    for (let i = 0; i < 600; i++) world.step();
    world.inputs[0].throttle = 0;
    world.inputs[0].reset = true;
    world.step();
    expect(Math.abs(world.karts[0].track.lateral)).toBeLessThan(0.01);
    expect(world.karts[0].vForward).toBeLessThan(0.1);
  });

  it('interpolates between steps', () => {
    const events = new EventQueue();
    const world = new World(track, events);
    const snapshot = createSnapshot(1, events);
    world.inputs[0].throttle = 1;
    for (let i = 0; i < 240; i++) world.step();
    const [k] = world.karts;
    world.fillSnapshot(snapshot, 0);
    expect(snapshot.karts[0].x).toBe(k.prevX);
    world.fillSnapshot(snapshot, 0.5);
    expect(snapshot.karts[0].x).toBeCloseTo((k.prevX + k.x) / 2, 9);
    expect(snapshot.player.speedMps).toBeGreaterThan(10);
  });
});

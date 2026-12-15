import { beforeAll, describe, expect, it } from 'vitest';
import spec from '../../data/track_farm_island.spec.json' with { type: 'json' };
import { tuning } from '../../src/core/config.js';
import { EventType, RaceState, WorldEvent } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { WorldEvents } from '../../src/sim/course/world-events.js';
import { placeKart } from '../../src/sim/kart/kart-physics.js';
import { collideKarts } from '../../src/sim/race/collisions.js';
import { Race } from '../../src/sim/race/race-director.js';
import { chargeNitro } from '../../src/sim/race/slipstream.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { World } from '../../src/sim/world.js';
import { runRace } from '../../tools/race_sim.mjs';

const track = compileTrack(spec);
const STEP = 1 / 120;

describe('rivals', () => {
  let result;
  beforeAll(() => {
    result = runRace(track, { seed: 4, laps: 2 });
  });

  it('all finish close together, on the road', () => {
    const times = result.times.slice(1);
    expect(Math.max(...times)).toBeLessThan(Infinity);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(20);
    expect(result.walls + result.respawns).toBeLessThan(5);
    expect(result.offroad).toBeLessThan(15);
    expect(result.overtakes).toBeGreaterThan(5);
  });

  it('repeats the same race from the same seed', () => {
    expect(runRace(track, { seed: 4, laps: 2 })).toEqual(result);
  });

  it('is slower on easy than on hard', () => {
    const mean = (pace) => {
      const { times } = runRace(track, { seed: 2, laps: 2, pace: tuning.rivals.pace[pace] });
      return times.slice(1).reduce((s, t) => s + t, 0) / 7;
    };
    expect(mean('easy')).toBeGreaterThan(mean('hard') + 3);
  });
});

describe('contact between karts', () => {
  const setup = () => {
    const events = new EventQueue();
    const { karts } = new World(track, events, 2);
    const [a, b] = karts;
    placeKart(a, track, 60, 0);
    placeKart(b, track, 63, 0);
    a.vx = -Math.sin(a.yaw) * 20;
    a.vz = -Math.cos(a.yaw) * 20;
    return { events, karts, a, b };
  };

  it('separates them and passes speed on without creating any', () => {
    const { events, karts, a, b } = setup();
    collideKarts(karts, events);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3);
    const [va, vb] = [Math.hypot(a.vx, a.vz), Math.hypot(b.vx, b.vz)];
    expect(vb).toBeGreaterThan(va);
    expect(va + vb).toBeCloseTo(20, 5);
    expect(events.at(0).type).toBe(EventType.BUMP);
  });

  it('lets ghosts through', () => {
    const { events, karts, a, b } = setup();
    b.invulnT = 1;
    collideKarts(karts, events);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(3, 1);
    expect(events.count).toBe(0);
  });

  it('charges nitro in the tow only', () => {
    const { karts, a, b } = setup();
    placeKart(b, track, 68, 0);
    a.vForward = 30;
    for (let i = 0; i < 240; i++) chargeNitro(karts, track.length, STEP);
    expect(a.nitro).toBeGreaterThan(0.08);
    expect(b.nitro).toBe(0);
  });
});

describe('show events', () => {
  const setup = (kind) => {
    const events = new EventQueue(256);
    const show = new WorldEvents(track, events, true);
    const { karts } = new World(track, events, 1);
    show.deck = [kind, kind, kind, kind];
    const run = (seconds, each = () => {}) => {
      for (let t = 0; t < seconds; t += STEP) {
        show.step(karts, 100, true, STEP);
        each();
      }
    };
    run(tuning.events.first + tuning.events.warn + 0.1);
    return { events, show, k: karts[0], run };
  };

  it('warns first, then runs and ends', () => {
    const { show, run } = setup(WorldEvent.STORM);
    expect(show.active).toBe(true);
    run(10);
    expect(show.storm).toBe(1);
    run(tuning.events.duration[0] - 9);
    expect([show.kind, show.storm]).toEqual([WorldEvent.NONE, 0]);
  });

  it('makes the road slippery only during the storm', () => {
    const { k, run } = setup(WorldEvent.STORM);
    run(5);
    expect(k.weatherGrip).toBeCloseTo(tuning.events.stormGrip);
    run(tuning.events.duration[0]);
    expect(k.weatherGrip).toBe(1);
  });

  it('fills the nitro once per kart in the UFO beam', () => {
    const { show, k, events, run } = setup(WorldEvent.UFO);
    const follow = () => {
      k.track.s = show.s;
      k.track.lateral = show.lateral;
    };
    run(0.1, follow);
    expect(k.nitro).toBe(1);
    k.nitro = 0;
    run(1, follow);
    expect(k.nitro).toBe(0);
    const beams = Array.from({ length: events.count }, (_, i) => events.at(i).type);
    expect(beams.filter((t) => t === EventType.BEAM)).toHaveLength(1);
  });

  it('gives gold once until it grows back', () => {
    const { show, k, run } = setup(WorldEvent.HARVEST);
    k.track.s = show.itemS[3];
    k.track.lateral = show.itemLat[3];
    run(1);
    expect(k.nitro).toBeCloseTo(tuning.events.goldCharge);
  });

  it('starts nothing when switched off', () => {
    const race = new Race(track, new EventQueue(), { kartCount: 1 });
    while (race.state < RaceState.RACING) race.step();
    for (let i = 0; i < 120 * 30; i++) race.step();
    expect(race.show.kind).toBe(WorldEvent.NONE);
  });
});

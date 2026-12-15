import { describe, expect, it } from 'vitest';
import spec from '../../data/track_ardenne.spec.json' with { type: 'json' };
import { tuning } from '../../src/core/config.js';
import { STEP } from '../../src/core/constants.js';
import { EventType, RaceState } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { GhostDriver } from '../../src/sim/ai/ghost-driver.js';
import { placeKart } from '../../src/sim/kart/kart-physics.js';
import { updateLaps } from '../../src/sim/race/lap-timer.js';
import { createRaceEntry } from '../../src/sim/race/race-entry.js';
import { Race } from '../../src/sim/race/race-director.js';
import { updateStandings } from '../../src/sim/race/standings.js';
import { createSnapshot } from '../../src/sim/snapshot.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';

const track = compileTrack(spec);
const { race: rules, boost, respawn } = tuning;
const PRE_RACE = rules.introSeconds + rules.gridSeconds + rules.countdownSeconds;

/** Race plus an event log; `drive` decides the inputs before every step. */
function setup(options) {
  const events = new EventQueue();
  const race = new Race(track, events, { laps: 3, ...options });
  const log = [];
  const r = {
    race,
    log,
    events,
    k: race.world.karts[0],
    e: race.entries[0],
    input: race.inputs[0],
    run(seconds, until = () => false, drive = () => {}) {
      const steps = Math.round(seconds / STEP);
      for (let i = 0; i < steps && !until(); i++) {
        drive();
        race.step();
        r.input.reset = false;
        for (let n = 0; n < events.count; n++) log.push({ t: race.time, ...events.at(n) });
        events.clear();
      }
      return r;
    },
    toGo: (drive) => r.run(PRE_RACE + 1, () => race.state === RaceState.RACING, drive),
    of: (type) => log.filter((event) => event.type === type),
  };
  return r;
}

/** Puts the player at a track position with a forward speed. */
function putAt(r, s, speed = 0) {
  placeKart(r.k, track, s, 0);
  r.k.vx = -Math.sin(r.k.yaw) * speed;
  r.k.vz = -Math.cos(r.k.yaw) * speed;
}

describe('full race', () => {
  const r = setup();
  const driver = new GhostDriver(track);
  const states = [r.race.state];
  r.run(
    400,
    () => r.race.state === RaceState.RESULTS,
    () => {
      driver.think(r.k, r.input);
      if (states.at(-1) !== r.race.state) states.push(r.race.state);
    }
  );
  states.push(r.race.state);

  it('walks through every phase', () => {
    const { INTRO, GRID, COUNTDOWN, RACING, FINISHED, RESULTS } = RaceState;
    expect(states).toEqual([INTRO, GRID, COUNTDOWN, RACING, FINISHED, RESULTS]);
    expect(r.of(EventType.COUNTDOWN).map((e) => e.a)).toEqual([3, 2, 1]);
    expect(r.of(EventType.GO).length).toBe(1);
  });

  it('times laps, sectors and the total consistently', () => {
    const laps = r.of(EventType.LAP);
    const sectors = r.of(EventType.SECTOR);
    const [finish] = r.of(EventType.FINISH);
    console.log(
      `MEASURED race: ${laps.map((e) => e.b.toFixed(3)).join(' / ')} = ${finish.b.toFixed(3)} s`
    );
    expect(laps.map((e) => e.a)).toEqual([1, 2, 3]);
    expect(laps.reduce((sum, e) => sum + e.b, 0)).toBeCloseTo(finish.b, 9);
    expect(Math.abs(laps[2].b - laps[1].b)).toBeLessThan(0.05);
    expect(r.e.bestLap).toBe(Math.min(...laps.map((e) => e.b)));
    expect(laps.map((e) => e.c)).toEqual(
      laps.map((e, i) => (laps.slice(0, i).every((p) => e.b < p.b) ? 1 : 0))
    );
    expect(sectors.map((e) => e.a)).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2]);
    expect(r.of(EventType.FINISH).length).toBe(1);
    expect(finish.a).toBe(1);
    expect(r.of(EventType.WRONG_WAY).length + r.of(EventType.RESPAWN).length).toBe(0);
  });

  it('shows the result in the snapshot and restarts cleanly', () => {
    const snapshot = createSnapshot(1, r.events);
    r.race.fillSnapshot(snapshot, 1);
    expect(snapshot.karts[0].finished).toBe(true);
    expect(snapshot.karts[0].totalTime).toBe(r.e.totalTime);
    r.race.restart();
    const fresh = setup();
    r.run(6, undefined, () => driver.think(r.k, r.input));
    fresh.run(6, undefined, () => driver.think(fresh.k, fresh.input));
    expect(r.k.x).toBe(fresh.k.x);
    expect(r.e).toEqual(fresh.e);
  });
});

describe('countdown and start boost', () => {
  /** Presses the throttle `lead` seconds before GO (negative = after) and returns the launch. */
  const start = (lead, holdFor = Infinity) => {
    const r = setup();
    const press = PRE_RACE - lead;
    let t = 0;
    const drive = () => {
      r.input.throttle = t >= press - STEP / 2 && t < press + holdFor ? 1 : 0;
      t += STEP;
    };
    r.toGo(drive);
    expect(r.k.track.s).toBeCloseTo(110, 3); // nobody moves before GO
    const boosts = r.log.filter((e) => e.type === EventType.BOOST_START).length;
    r.run(0.5, undefined, drive);
    return { boosts, speed: r.k.vForward };
  };

  it('rewards the throttle only inside the window', () => {
    const window = boost.startWindow[1];
    expect([0.05, 0.25, window - 0.02].map((lead) => start(lead).boosts)).toEqual([1, 1, 1]);
    expect([window + 0.05, 2, -0.1].map((lead) => start(lead).boosts)).toEqual([0, 0, 0]);
    expect(start(0.3, 0.1).boosts).toBe(0); // released before GO
  });

  it('punishes an early throttle with wheelspin', () => {
    expect(start(0.25).speed).toBeGreaterThan(10);
    expect(start(2).speed).toBeLessThan(0.1);
    expect(start(-0.01).speed).toBeGreaterThan(4);
  });
});

describe('checkpoints', () => {
  const feed = (e, from, to, log) => {
    const events = new EventQueue();
    const stride = from < to ? 0.4 : -0.4;
    e.prevS = ((from % track.length) + track.length) % track.length;
    for (let s = from; from < to ? s < to : s > to; s += stride) {
      const wrapped = ((s % track.length) + track.length) % track.length;
      feed.time += STEP;
      updateLaps(e, 0, wrapped, feed.time, track, 3, events);
    }
    for (let i = 0; i < events.count; i++) log.push(events.at(i).type);
  };
  feed.time = 0;
  const line = track.startLineS;
  const { length } = track;

  it('does not count a lap when a checkpoint was skipped', () => {
    const e = createRaceEntry();
    const log = [];
    feed(e, line - 10, line + 700, log);
    feed(e, line + 1200, line + length + 50, log); // cut across the infield
    expect(e.lap).toBe(1);
    expect(log).not.toContain(EventType.LAP);
    feed(e, line + 50, line + length + 50, log); // honest lap
    expect(e.lap).toBe(2);
  });

  it('does not count laps for shuttling over the line', () => {
    const e = createRaceEntry();
    const log = [];
    feed(e, line - 10, line + 20, log);
    for (let i = 0; i < 5; i++) {
      feed(e, line + 20, line - 20, log);
      expect(e.distance).toBeLessThan(1.001);
      feed(e, line - 20, line + 20, log);
    }
    expect(e.lap).toBe(1);
    expect(log).not.toContain(EventType.LAP);
  });
});

describe('respawn', () => {
  const gates = track.checkpoints;

  it('rescues on a manual reset, with protection and no skipped checkpoint', () => {
    const r = setup().toGo();
    putAt(r, 110, 20);
    r.run(2);
    expect(r.e.lastGate).toBe(0);
    const s = r.k.track.s;
    r.input.reset = true;
    r.run(respawn.fade + 2 * STEP);
    expect(r.of(EventType.RESPAWN).length).toBe(1);
    expect(Math.abs(r.k.track.lateral)).toBeLessThan(0.01);
    expect(Math.abs(r.k.track.s - s)).toBeLessThan(15);
    expect(r.k.invulnT).toBeGreaterThan(1.9);
    r.input.throttle = 1;
    r.run(1);
    expect(r.k.vForward).toBeGreaterThan(3); // controls are back
    r.input.throttle = 0;
    putAt(r, gates[5] + 30); // somewhere it has no right to be
    r.input.reset = true;
    r.run(1);
    expect(r.k.track.s).toBeCloseTo(gates[0], 1);
  });

  it('rescues a kart that cannot move although it has throttle', () => {
    const r = setup().toGo();
    r.input.throttle = 1;
    const pin = () => {
      r.k.vx = r.k.vz = 0;
    };
    r.run(respawn.stuckTime - 0.1, undefined, pin);
    expect(r.e.respawning).toBe(false);
    r.run(0.8, undefined, pin);
    expect(r.of(EventType.RESPAWN).length).toBe(1);
  });

  it('rescues a kart outside the track', () => {
    const r = setup().toGo();
    const out = () => {
      if (r.of(EventType.RESPAWN).length === 0) r.k.track.inBounds = false;
    };
    // The walls normally prevent this, so the flag is forced through the query.
    const { query } = track;
    track.query = function (...args) {
      const sample = query.apply(this, args);
      out();
      return sample;
    };
    r.run(respawn.offTrackTime + 1);
    delete track.query;
    expect(r.of(EventType.RESPAWN).length).toBe(1);
    expect(r.k.track.inBounds).toBe(true);
  });

  it('leaves a parked kart alone', () => {
    const r = setup().toGo();
    r.run(8);
    expect(r.of(EventType.RESPAWN).length).toBe(0);
  });
});

describe('wrong way', () => {
  it('warns after the delay and clears when turning around', () => {
    const r = setup().toGo();
    putAt(r, 300);
    r.k.yaw += Math.PI;
    r.input.throttle = 1;
    r.run(3, () => r.e.wrongWay);
    expect(r.e.wrongWay).toBe(true);
    putAt(r, 300, 10);
    r.run(0.1);
    expect(r.of(EventType.WRONG_WAY).map((e) => e.a)).toEqual([1, 0]);
  });
});

describe('standings', () => {
  it('orders by distance, then by finish time, and reports overtakes once', () => {
    const events = new EventQueue();
    const entries = [0, 1, 2].map((i) => Object.assign(createRaceEntry(), { place: i + 1 }));
    const order = Int32Array.of(0, 1, 2);
    entries[0].distance = 1.2;
    entries[1].distance = 1.5;
    entries[2].distance = 1.1;
    updateStandings(order, entries, events);
    expect([...order]).toEqual([1, 0, 2]);
    expect(events.count).toBe(2);
    updateStandings(order, entries, events);
    expect(events.count).toBe(2);
    Object.assign(entries[2], { finished: true, totalTime: 200 });
    Object.assign(entries[0], { finished: true, totalTime: 199 });
    updateStandings(order, entries, events);
    expect(entries.map((e) => e.place)).toEqual([1, 3, 2]);
  });

  it('marks karts that do not finish in time and ends the race', () => {
    const r = setup({ kartCount: 2, laps: 1 });
    const driver = new GhostDriver(track);
    r.run(
      200,
      () => r.race.state === RaceState.RESULTS,
      () => driver.think(r.k, r.input)
    );
    const [winner, parked] = r.race.entries;
    expect(winner.place).toBe(1);
    expect(parked.dnf).toBe(true);
    expect(parked.finished).toBe(false);
    expect(r.race.time - winner.totalTime).toBeCloseTo(rules.dnfAfterWinner, 1);
  });
});

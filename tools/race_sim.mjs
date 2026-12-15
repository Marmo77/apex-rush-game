// Headless races with computer rivals: lap times, spread at the finish, hits, overtakes.
// Usage: node tools/race_sim.mjs [races] [easy|normal|hard]   kart 0 is the plain autopilot
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tuning } from '../src/core/config.js';
import { EventType, RaceState } from '../src/core/enums.js';
import { EventQueue } from '../src/core/events.js';
import { Race } from '../src/sim/race/race-director.js';
import { compileTrack } from '../src/sim/track/spec-compiler.js';

/** @param {any} track @param {{seed?:number, pace?:number, laps?:number}} options */
export function runRace(track, { seed = 1, pace = tuning.rivals.pace.normal, laps = 5 } = {}) {
  const events = new EventQueue(1024);
  const race = new Race(track, events, { kartCount: 8, rivals: true, show: true, seed, laps });
  race.pace = pace;
  race.restart();
  const count = {};
  let offroad = 0;
  while (race.state !== RaceState.RESULTS && race.time < 600) {
    race.autopilot.think(race.world.karts[0], race.inputs[0]);
    race.step();
    for (const k of race.world.karts) if (k.offroad && k.id > 0) offroad += 1 / 120;
    for (let i = 0; i < events.count; i++) {
      const { type } = events.at(i);
      count[type] = (count[type] ?? 0) + 1;
    }
    events.clear();
  }
  const of = (type) => count[EventType[type]] ?? 0;
  return {
    times: race.entries.map((e) => (e.dnf ? Infinity : e.totalTime)),
    best: race.entries.map((e) => e.bestLap),
    offroad,
    hits: of('OBSTACLE_HIT'),
    walls: of('WALL_HIT'),
    bumps: of('BUMP'),
    overtakes: of('PLACE_CHANGE') / 2,
    chickens: of('CHICKEN'),
    beams: of('BEAM'),
    gold: of('GOLD'),
    respawns: of('RESPAWN'),
    shows: of('WORLD_EVENT') / 3,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const track = compileTrack(
    JSON.parse(fs.readFileSync('data/track_farm_island.spec.json', 'utf8'))
  );
  const pace = tuning.rivals.pace[process.argv[3] ?? 'normal'];
  for (let seed = 1; seed <= Number(process.argv[2] ?? 3); seed++) {
    const { times, best, ...rest } = runRace(track, { seed, pace });
    console.log(`seed ${seed}  ${times.map((t) => t.toFixed(1)).join(' ')}`);
    console.log(`  best laps ${best.map((t) => t.toFixed(1)).join(' ')}`);
    console.log(`  ${JSON.stringify(rest)}`);
  }
}

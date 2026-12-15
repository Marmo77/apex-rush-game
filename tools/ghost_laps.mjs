// Headless laps with the ghost driver. Usage: node tools/ghost_laps.mjs [laps=5] [kart.key=value ...]
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tuning } from '../src/core/config.js';
import { EventType } from '../src/core/enums.js';
import { EventQueue } from '../src/core/events.js';
import { GhostDriver } from '../src/sim/ai/ghost-driver.js';
import { compileTrack } from '../src/sim/track/spec-compiler.js';
import { World } from '../src/sim/world.js';

/** Drives from the grid; lap 1 starts at the start line. */
export function driveLaps(track, laps) {
  const events = new EventQueue();
  const world = new World(track, events);
  const driver = new GhostDriver(track);
  const [k] = world.karts;
  const result = { laps: [], wallHits: 0, offroadS: 0, brakeS: 0, minSpeed: Infinity, maxSpeed: 0 };
  const fromLine = () => (k.track.s - track.startLineS + track.length) % track.length;
  let last = fromLine();
  let started = -1;
  for (let i = 0; i < laps * 120 * 200 && result.laps.length < laps; i++) {
    driver.think(k, world.inputs[0]);
    world.step();
    for (let e = 0; e < events.count; e++) {
      if (events.at(e).type === EventType.WALL_HIT) result.wallHits++;
    }
    events.clear();
    const now = fromLine();
    if (last - now > track.length / 2) {
      if (started >= 0) result.laps.push((world.steps - started) / 120);
      started = world.steps;
    }
    last = now;
    if (started < 0) continue;
    if (k.offroad) result.offroadS += 1 / 120;
    if (world.inputs[0].brake > 0) result.brakeS += 1 / 120;
    result.minSpeed = Math.min(result.minSpeed, k.vForward);
    result.maxSpeed = Math.max(result.maxSpeed, k.vForward);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const arg of process.argv.slice(3)) {
    const [path, value] = arg.split('=');
    const [group, key] = path.split('.');
    if (typeof tuning[group]?.[key] !== 'number') throw new Error(`Unknown constant ${path}`);
    tuning[group][key] = Number(value);
  }
  const spec = JSON.parse(
    fs.readFileSync(process.env.TRACK ?? 'data/track_farm_island.spec.json', 'utf8')
  );
  const r = driveLaps(compileTrack(spec), Number(process.argv[2] ?? 5));
  console.log(
    `[ghost] laps ${r.laps.map((t) => t.toFixed(2)).join(' ')} s | wall ${r.wallHits} | offroad ${r.offroadS.toFixed(1)} s | braking ${r.brakeS.toFixed(1)} s | ${(r.minSpeed * 3.6).toFixed(0)}-${(r.maxSpeed * 3.6).toFixed(0)} km/h`
  );
}

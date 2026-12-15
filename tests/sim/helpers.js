import { STEP } from '../../src/core/constants.js';
import { Surface } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { createInputFrame } from '../../src/core/input/input-frame.js';
import { placeKart, stepKart } from '../../src/sim/kart/kart-physics.js';
import { createKartState } from '../../src/sim/kart/kart-state.js';

/** Infinite straight road towards -Z. `surface` and `height` depend on s. */
export function flatTrack({ surface = () => Surface.ASPHALT, height = () => 0, wall = 1e9 } = {}) {
  const fill = (x, z, out) => {
    out.s = -z;
    out.lateral = -x;
    out.halfWidth = 8;
    out.wallLat = wall;
    out.x = x;
    out.z = z;
    out.y = height(-z);
    out.surface = surface(-z);
    return out;
  };
  return {
    query: (x, z, _y, _seg, out) => fill(x, z, out),
    sampleAt: (s, out, lateral = 0) => fill(-lateral, -s, out),
  };
}

/** One kart on a track with a simple driver loop. `speed` is the initial forward speed. */
export function rig(track = flatTrack(), { speed = 0, yaw = 0, s = 0, lateral = 0 } = {}) {
  const k = createKartState(0);
  const events = new EventQueue();
  const input = createInputFrame();
  placeKart(k, track, s, lateral);
  k.yaw += yaw;
  k.vx = -Math.sin(k.yaw) * speed;
  k.vz = -Math.cos(k.yaw) * speed;
  const log = [];
  const r = {
    k,
    input,
    log,
    t: 0,
    speed: () => Math.hypot(k.vx, k.vz),
    /** Steps until `until()` is true or `seconds` pass; returns elapsed time. */
    run(seconds, until = () => false) {
      const start = r.t;
      while (r.t - start < seconds - STEP / 2 && !until()) {
        stepKart(k, input, STEP, track, events);
        r.t += STEP;
        for (let i = 0; i < events.count; i++) log.push({ t: r.t, ...events.at(i) });
        events.clear();
      }
      return r.t - start;
    },
    count: (type) => log.filter((e) => e.type === type).length,
    first: (type, a) => log.find((e) => e.type === type && (a === undefined || e.a === a)),
  };
  return r;
}

// @ts-check
import { tuning } from '../../core/config.js';
import { EventType, Surface } from '../../core/enums.js';

/** Smooth pseudo-noise in [-1, 1]: two octaves of incommensurate sines. @hot @param {number} t @param {number} seed */
const noise = (t, seed) =>
  (Math.sin(t + seed) + Math.sin(t * 1.73 + seed * 2.1)) * 0.35 + Math.sin(t * 3.1 + seed) * 0.3;

/** Camera shake: continuous rumble from the surface plus decaying impacts. */
export class CameraShake {
  constructor() {
    this.phase = 0;
    this.impact = 0;
    /** Offsets for the current frame: metres right/up and radians of roll. */
    this.x = 0;
    this.y = 0;
    this.roll = 0;
  }

  /** @hot @param {import('../../sim/snapshot.js').Snapshot} snapshot @param {number} dt */
  update(snapshot, dt) {
    const t = tuning.camera.shake;
    const { events, player, playerIdx } = snapshot;
    this.impact *= Math.exp(-dt / t.decay);
    for (let i = 0; i < events.count; i++) {
      const e = events.at(i);
      const hit = e.type === EventType.WALL_HIT || e.type === EventType.LAND;
      if (!hit || e.kart !== playerIdx) continue;
      this.impact = Math.min(t.maxImpact, Math.max(this.impact, e.a * t.impactGain));
    }
    let rumble = 0;
    if (!player.airborne && player.speedMps > t.minSpeed) {
      if (player.offroad) rumble = t.offroad;
      else if (player.surface === Surface.KERB) rumble = t.kerb;
    }
    const amplitude = Math.max(rumble, this.impact);
    this.phase += dt * t.hz * 2 * Math.PI;
    this.x = noise(this.phase, 1) * amplitude * t.metres;
    this.y = noise(this.phase, 5) * amplitude * t.metres;
    this.roll = noise(this.phase * 0.7, 9) * amplitude * t.rollDeg * (Math.PI / 180);
  }
}

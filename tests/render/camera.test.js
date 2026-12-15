import { describe, expect, it } from 'vitest';
import { tuning } from '../../src/core/config.js';
import { BoostKind, EventType } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { CameraRig } from '../../src/render/camera/camera-rig.js';
import { createSnapshot } from '../../src/sim/snapshot.js';

const DT = 1 / 60;

/** Kart driving towards -Z at `speed`. */
function setup({ speed = 30, reduceMotion = false } = {}) {
  const events = new EventQueue();
  const snapshot = createSnapshot(1, events);
  const rig = new CameraRig(reduceMotion);
  const [k] = snapshot.karts;
  k.speed = snapshot.player.speedMps = speed;
  const run = (seconds, dtOf = () => DT, lookBack = false) => {
    for (let t = 0, i = 0; t < seconds; i++) {
      const dt = dtOf(i);
      t += dt;
      k.z -= speed * dt;
      rig.update(snapshot, dt, lookBack);
      events.clear();
    }
  };
  return { rig, snapshot, events, k, run };
}

describe('camera rig', () => {
  it('sits behind and above the kart, looking forward', () => {
    const { rig, k, run } = setup();
    run(2);
    const { position: p } = rig.camera;
    expect(p.z - k.z).toBeGreaterThan(tuning.camera.distance);
    expect(p.z - k.z).toBeLessThan(tuning.camera.distance + tuning.camera.speedStretch);
    expect(p.y - k.y).toBeCloseTo(tuning.camera.height, 2);
    expect(p.x).toBeCloseTo(k.x, 6);
  });

  it('does not jitter when frame times are uneven', () => {
    const { rig, k, run } = setup({ speed: 39 });
    run(2);
    const before = rig.camera.position.z - k.z;
    run(0.5, (i) => (i % 2 ? 1 / 30 : 1 / 120));
    expect(rig.camera.position.z - k.z).toBeCloseTo(before, 2);
  });

  it('looks back while the control is held and cycles three modes', () => {
    const { rig, k, run } = setup();
    run(0.5, undefined, true);
    expect(rig.camera.position.z).toBeLessThan(k.z);
    rig.nextMode();
    run(2);
    expect(rig.camera.position.y - k.y).toBeCloseTo(tuning.camera.far.height, 1);
    rig.nextMode();
    run(2);
    expect(rig.camera.position.y - k.y).toBeCloseTo(tuning.camera.cockpit.height, 1);
    rig.nextMode();
    expect(rig.mode).toBe(0);
  });

  it('turns into a drift and snaps after a teleport', () => {
    const { rig, k, run } = setup();
    run(1);
    k.driftDir = 1;
    run(2);
    expect((rig.driftYaw * 180) / Math.PI).toBeCloseTo(tuning.camera.driftYawOffsetDeg, 1);
    k.x += 500;
    run(DT / 2);
    expect(Math.abs(rig.camera.position.x - k.x)).toBeLessThan(2);
  });

  it('widens the view in a boost and shakes on impact, unless motion is reduced', () => {
    for (const reduceMotion of [false, true]) {
      const { rig, snapshot, events, run } = setup({ reduceMotion });
      run(1);
      const calm = rig.camera.fov;
      const roll = rig.camera.position.x;
      events.push(EventType.BOOST_START, 0, BoostKind.DRIFT);
      events.push(EventType.WALL_HIT, 0, 15);
      snapshot.player.boostT01 = 1;
      run(DT / 2);
      expect(rig.camera.position.x !== roll).toBe(!reduceMotion);
      run(1);
      expect(rig.camera.fov).toBeGreaterThan(calm + 8);
    }
  });
});

import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { tuning } from '../../src/core/config.js';
import { KartAnimator } from '../../src/render/models/kart-animator.js';
import { KartFleet } from '../../src/render/models/kart-fleet.js';
import {
  buildKartGeometry,
  countTriangles,
  digitMask,
  WHEEL_RADIUS,
  WHEELS,
} from '../../src/render/models/kart-factory.js';
import { createSnapshot } from '../../src/sim/snapshot.js';

const levels = buildKartGeometry();
const geometries = levels.flatMap((parts) => Object.values(parts).filter(Boolean));

/** Triangles whose winding disagrees with the shading normal. */
function flipped(geometry) {
  const p = geometry.attributes.position.array;
  const n = geometry.attributes.normal.array;
  const index = geometry.index.array;
  let bad = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const dot =
      (u[1] * v[2] - u[2] * v[1]) * n[a] +
      (u[2] * v[0] - u[0] * v[2]) * n[a + 1] +
      (u[0] * v[1] - u[1] * v[0]) * n[a + 2];
    if (dot < -1e-9) bad++;
  }
  return bad / (index.length / 3);
}

describe('kart model', () => {
  it('stays within the triangle budget of every level', () => {
    const [near, middle, far] = levels.map(countTriangles);
    expect(near).toBeLessThanOrEqual(50000);
    expect(middle).toBeLessThanOrEqual(20000);
    expect(far).toBeLessThanOrEqual(8000);
  });

  it('keeps the frozen dimensions', () => {
    const { body } = levels[0];
    body.computeBoundingBox();
    const { min, max } = body.boundingBox;
    expect(max.z - min.z).toBeCloseTo(3.4, 0);
    expect(Math.abs(max.z - min.z - 3.4)).toBeLessThan(0.1);
    expect(max.y).toBeLessThan(1.15);
    expect(min.y).toBeGreaterThan(0.03);
    expect(max.x).toBeLessThanOrEqual(1);
    expect(WHEEL_RADIUS).toBe(tuning.kart.wheelRadius);
    expect(WHEELS[2][2] - WHEELS[0][2]).toBeCloseTo(2.2);
  });

  it('has finite data, unit normals and outward faces', () => {
    for (const g of geometries) {
      expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
      const n = g.attributes.normal.array;
      for (let i = 0; i < n.length; i += 3) {
        expect(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1)).toBeLessThan(0.01);
      }
      expect(flipped(g)).toBeLessThan(0.005);
    }
  }, 20000);

  it('encodes start numbers as seven segments', () => {
    const lit = [6, 2, 5, 5, 4, 5, 6, 3, 7, 6];
    lit.forEach((count, digit) => {
      expect(digitMask(digit).toString(2).replaceAll('0', '')).toHaveLength(count);
    });
  });
});

describe('kart animator', () => {
  const simulate = (fps, seconds, drive) => {
    const k = createSnapshot(1, []).karts[0];
    const a = new KartAnimator();
    for (let i = 0; i < seconds * fps; i++) {
      drive(k, i / fps);
      a.update(k, 1 / fps);
    }
    return a;
  };
  const corner = (k, t) => {
    const yaw = t; // 1 rad/s to the left
    k.speed = 30;
    k.qy = Math.sin(yaw / 2);
    k.qw = Math.cos(yaw / 2);
    k.steerVis = 1;
  };

  it('leans out of a left-hand corner within the limit, alike at 30 and 120 FPS', () => {
    const slow = simulate(30, 3, corner);
    const fast = simulate(120, 3, corner);
    expect(fast.roll.x).toBeLessThan(-0.05);
    expect(fast.roll.x).toBeGreaterThan(-0.12);
    expect(slow.roll.x).toBeCloseTo(fast.roll.x, 2);
    expect(fast.wheelSteer).toBeGreaterThan(0.4);
  });

  it('dives under braking and glows its brakes', () => {
    const a = simulate(60, 0.8, (k, t) => {
      k.speed = 40 - 30 * t;
      k.braking = 1;
    });
    expect(a.pitch.x).toBeLessThan(-0.02);
    expect(a.brake).toBeGreaterThan(0.9);
    expect(a.heat).toBeGreaterThan(0.5);
  });

  it('counter-steers in a drift and survives a teleport', () => {
    const a = simulate(60, 1, (k) => {
      k.speed = 25;
      k.driftDir = 1;
    });
    expect(a.wheelSteer).toBeLessThan(-0.2);
    const k = createSnapshot(1, []).karts[0];
    k.y = 60;
    a.update(k, 1 / 60);
    expect(Math.abs(a.heave.x)).toBeLessThan(0.1);
  });
});

describe('kart fleet', () => {
  const draw = (z, count = 1) => {
    const fleet = new KartFleet();
    const snapshot = createSnapshot(count, []);
    snapshot.karts.forEach((k) => {
      k.qw = 1;
      k.z = z;
    });
    fleet.update(snapshot, 1 / 60, new PerspectiveCamera(60, 16 / 9, 0.1, 2000));
    return fleet;
  };

  it('picks one level of detail by distance', () => {
    for (const [z, level] of [
      [-5, 0],
      [-20, 1],
      [-80, 2],
    ]) {
      const counts = draw(z).parts.map((p) => p.body.mesh.count);
      expect(counts.findIndex((c) => c === 1)).toBe(level);
      expect(counts.reduce((a, b) => a + b)).toBe(1);
    }
  });

  it('draws at most three karts of a tight pack in full detail', () => {
    const counts = draw(-5, 8).parts.map((p) => p.body.mesh.count);
    expect(counts).toEqual([3, 5, 0]);
  });

  it('skips karts behind the camera but keeps their shadow near the player', () => {
    const fleet = draw(10, 8);
    expect(fleet.parts.every((p) => !p.body.mesh.visible)).toBe(true);
    expect(fleet.casters.body.mesh.count).toBe(8);
    expect(fleet.casters.wheelFront.mesh.count).toBe(16);
  });
});

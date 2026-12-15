import { describe, expect, it } from 'vitest';
import { tuning, validateTuning } from '../../src/core/config.js';
import { EventType } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import * as m from '../../src/core/math.js';
import { Pool } from '../../src/core/pool.js';
import { Rng } from '../../src/core/rng.js';

describe('Rng', () => {
  it('matches mulberry32 reference values', () => {
    const rng = new Rng(0);
    const out = [rng.next(), rng.next(), rng.next()];
    expect(out[0]).toBeCloseTo(0.26642920868471265, 12);
    expect(out[1]).toBeCloseTo(0.0003297457005828619, 12);
    expect(out[2]).toBeCloseTo(0.2232720274478197, 12);
  });

  it('replays from a saved state and stays in range', () => {
    const rng = new Rng(42);
    rng.next();
    const copy = new Rng(rng.state);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const v = rng.next();
      expect(v).toBe(copy.next());
      expect(v >= 0 && v < 1).toBe(true);
      sum += v;
    }
    expect(sum / 10000).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 100; i++) expect([0, 1, 2]).toContain(rng.int(3));
  });
});

describe('math', () => {
  it('wraps angles and interpolates along the short arc', () => {
    expect(m.wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI);
    expect(m.wrapAngle(-0.5)).toBeCloseTo(-0.5);
    expect(m.wrapAngle(m.lerpAngle(3, -3, 0.5))).toBeCloseTo(-Math.PI);
  });

  it('damp is frame-rate independent', () => {
    const once = m.damp(0, 1, 6, 0.1);
    let v = 0;
    for (let i = 0; i < 10; i++) v = m.damp(v, 1, 6, 0.01);
    expect(v).toBeCloseTo(once, 10);
  });

  it('approach never overshoots', () => {
    expect(m.approach(0, 1, 0.3)).toBeCloseTo(0.3);
    expect(m.approach(0.9, 1, 0.3)).toBe(1);
    expect(m.approach(0, -1, 5)).toBe(-1);
  });

  it('slerp hits the midpoint, takes the short path and stays unit length', () => {
    const a = m.quatFromAxisAngle([], 0, 1, 0, 0);
    const b = m.quatFromAxisAngle([], 0, 1, 0, 1);
    const half = m.quatFromAxisAngle([], 0, 1, 0, 0.5);
    const negB = b.map((v) => -v);
    for (const target of [b, negB]) {
      const out = m.quatSlerp([], a, target, 0.5);
      out.forEach((v, i) => expect(v).toBeCloseTo(half[i], 10));
    }
    expect(Math.hypot(...m.quatSlerp([], a, a, 0.3))).toBeCloseTo(1, 12);
  });
});

describe('EventQueue', () => {
  it('keeps order, reuses slots and clears', () => {
    const q = new EventQueue(4);
    q.push(EventType.GO);
    q.push(EventType.LAP, 2, 1, 71.5, 1);
    expect(q.count).toBe(2);
    expect(q.at(1)).toEqual({ type: EventType.LAP, kart: 2, a: 1, b: 71.5, c: 1 });
    const slot = q.at(0);
    q.clear();
    q.push(EventType.FINISH, 0);
    expect(q.at(0)).toBe(slot);
    expect(q.count).toBe(1);
  });

  it('drops the oldest event on overflow', () => {
    const q = new EventQueue(4);
    for (let i = 0; i < 6; i++) q.push(EventType.LAP, i);
    expect([0, 1, 2, 3].map((i) => q.at(i).kart)).toEqual([2, 3, 4, 5]);
    expect(q.dropped).toBe(2);
    expect(() => new EventQueue(3)).toThrow();
  });
});

describe('Pool', () => {
  it('hands out unique items, exhausts and ignores double release', () => {
    const pool = new Pool((i) => ({ i }), 3);
    expect([pool.acquire(), pool.acquire(), pool.acquire()]).toEqual([0, 1, 2]);
    expect(pool.acquire()).toBe(-1);
    pool.release(1);
    pool.release(1);
    pool.release(-1);
    expect(pool.freeCount).toBe(1);
    expect(pool.acquire()).toBe(1);
    expect(pool.acquire()).toBe(-1);
  });
});

describe('config', () => {
  it('accepts tuning.json and rejects broken data', () => {
    expect(tuning.kart.topSpeed).toBe(39);
    expect(() => validateTuning({ ...tuning, step: 1 / 60 })).toThrow(/step/);
    expect(() => validateTuning({ ...tuning, kart: { ...tuning.kart, accel0: NaN } })).toThrow(
      /tuning\.kart\.accel0/
    );
  });
});

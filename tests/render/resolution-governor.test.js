import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from '../../src/render/resolution-governor.js';

/** Runs `seconds` of frames whose duration depends on the current scale. */
function run(governor, seconds, frameMs) {
  let changes = 0;
  for (let t = 0; t < seconds * 1000;) {
    const ms = frameMs(governor.scale);
    t += ms;
    if (governor.push(ms)) changes++;
  }
  return changes;
}

describe('ResolutionGovernor', () => {
  it('keeps full resolution on a fast GPU', () => {
    const g = new ResolutionGovernor();
    expect(run(g, 30, () => 16.7)).toBe(0);
    expect(g.scale).toBe(1);
  });

  it('lowers the resolution until the frame rate is fine', () => {
    const g = new ResolutionGovernor();
    run(g, 6, (scale) => 8 + 20 * scale * scale);
    expect(g.scale).toBeLessThan(0.8);
    expect(8 + 20 * g.scale ** 2).toBeLessThan(20.5);
  });

  it('recovers after a temporary slowdown', () => {
    const g = new ResolutionGovernor();
    run(g, 5, () => 30);
    expect(g.scale).toBeLessThan(0.7);
    run(g, 40, () => 16.7);
    expect(g.scale).toBe(1);
  });

  it('does not keep switching when a step up fails', () => {
    const g = new ResolutionGovernor();
    run(g, 10, (scale) => (scale > 0.9 ? 26 : 16.7));
    expect(run(g, 300, (scale) => (scale > 0.9 ? 26 : 16.7))).toBeLessThan(12);
  });

  it('ignores single long hitches', () => {
    const g = new ResolutionGovernor();
    for (let i = 0; i < 50; i++) g.push(400);
    expect(g.scale).toBe(1);
  });
});

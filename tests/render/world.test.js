import { beforeAll, describe, expect, it } from 'vitest';
import { MeshLambertMaterial } from 'three';
import spec from '../../data/track_farm_island.spec.json';
import { Island } from '../../src/render/environment/island.js';
import { createScatter } from '../../src/render/environment/scatter.js';
import { buildCowBody, buildCowHead, buildCowLeg } from '../../src/render/models/props-cow.js';
import { compileTrack } from '../../src/sim/track/spec-compiler.js';
import { mapTransform } from '../../src/ui/minimap.js';

let track;
let island;
let world;

beforeAll(() => {
  track = compileTrack(spec);
  island = new Island(track, spec.environment.waterLevel);
  world = createScatter(track, island, new MeshLambertMaterial());
});

describe('island', () => {
  it('stays below the drivable surface everywhere on the road', () => {
    for (let s = 0; s < track.length; s += 7) {
      for (const side of [-0.9, 0, 0.9]) {
        const wall = track.sampleAt(s, {}, side).wallLat;
        const p = track.sampleAt(s, {}, side * wall);
        expect(island.shape(p.x, p.z)).toBeLessThan(p.y);
      }
    }
  });

  it('is surrounded by the sea', () => {
    const { heights, cols, rows, waterLevel } = island;
    for (let i = 0; i < cols; i++) {
      expect(heights[i]).toBeLessThan(waterLevel);
      expect(heights[(rows - 1) * cols + i]).toBeLessThan(waterLevel);
    }
    for (let j = 0; j < rows; j++) {
      expect(heights[j * cols]).toBeLessThan(waterLevel);
      expect(heights[j * cols + cols - 1]).toBeLessThan(waterLevel);
    }
  });

  it('keeps the whole track above the water', () => {
    expect(Math.min(...track.samples.y)).toBeGreaterThan(island.waterLevel + 1);
  });
});

describe('scenery', () => {
  it('places nothing inside the boundary', () => {
    for (const [kind, items] of world.scatter.items) {
      if (kind === 'cloud' || kind === 'boat') continue;
      for (const { matrix } of items) {
        const { distance, wall } = island.locate(matrix.elements[12], matrix.elements[14]);
        expect(distance, kind).toBeGreaterThan(wall);
      }
    }
  });

  it('stays within the triangle budget even with nothing culled', () => {
    let triangles = 0;
    for (const { geometry, count } of world.group.children) {
      triangles += (geometry.index.count / 3) * count;
    }
    expect(triangles).toBeLessThan(1_100_000);
  });

  it('keeps a cow below 6k triangles', () => {
    const size = (g) => g.index.count / 3;
    const cow = size(buildCowBody()) + size(buildCowHead()) + 4 * size(buildCowLeg());
    expect(cow).toBeLessThan(6000);
  });
});

describe('minimap', () => {
  it('fits the whole lap into its box', () => {
    const m = mapTransform(track);
    const { x, z } = track.samples;
    for (let i = 0; i < x.length; i++) {
      const [px, py] = [x[i] * m.scale + m.offsetX, z[i] * m.scale + m.offsetY];
      expect(px).toBeGreaterThan(20);
      expect(px).toBeLessThan(m.width - 20);
      expect(py).toBeGreaterThan(20);
      expect(py).toBeLessThan(m.height - 20);
    }
  });
});

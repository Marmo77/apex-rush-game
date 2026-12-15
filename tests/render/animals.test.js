import { describe, expect, it } from 'vitest';
import drivers from '../../data/drivers.json';
import { ANIMAL_COUNT, buildAnimal } from '../../src/render/models/animals.js';

const triangles = (/** @type {any} */ g) => g.index.count / 3;

describe('animal drivers', () => {
  it('has one head per driver in data/drivers.json', () => {
    expect(ANIMAL_COUNT).toBe(drivers.length);
  });

  it('stays within the triangle budget', () => {
    for (let i = 0; i < ANIMAL_COUNT; i++) {
      expect(triangles(buildAnimal(i, true))).toBeLessThanOrEqual(4000);
      expect(triangles(buildAnimal(i, false))).toBeLessThanOrEqual(600);
    }
  });

  it('gives every vertex a loose weight between 0 and 1', () => {
    for (let i = 0; i < ANIMAL_COUNT; i++) {
      const g = buildAnimal(i, true);
      const loose = g.attributes.aLoose;
      expect(loose.count).toBe(g.attributes.position.count);
      for (let v = 0; v < loose.count; v++) {
        expect(loose.getY(v)).toBeGreaterThanOrEqual(0);
        expect(loose.getY(v)).toBeLessThanOrEqual(1);
      }
    }
  });
});

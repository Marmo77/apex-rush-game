import { describe, expect, it } from 'vitest';
import drivers from '../../data/drivers.json';
import { cycle, LAP_OPTIONS, RACER_OPTIONS } from '../../src/ui/lobby.js';
import { ordinal } from '../../src/ui/results.js';

describe('lobby and results', () => {
  it('cycles options and wraps around', () => {
    expect(cycle(LAP_OPTIONS, 3)).toBe(5);
    expect(cycle(LAP_OPTIONS, 5)).toBe(1);
    expect(cycle(RACER_OPTIONS, 8)).toBe(2);
  });

  it('names places in English', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
    ]);
  });

  it('has a full grid of uniquely named drivers', () => {
    expect(drivers.length).toBe(Math.max(...RACER_OPTIONS));
    expect(new Set(drivers.map((d) => d.name)).size).toBe(drivers.length);
  });
});

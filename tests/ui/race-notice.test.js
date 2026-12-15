import { describe, expect, it } from 'vitest';
import { RaceState } from '../../src/core/enums.js';
import { EventQueue } from '../../src/core/events.js';
import { createSnapshot } from '../../src/sim/snapshot.js';
import { formatTime } from '../../src/ui/format.js';
import { message } from '../../src/ui/race-notice.js';

describe('race texts', () => {
  it('formats times without rounding up', () => {
    expect(formatTime(0)).toBe('0:00.000');
    expect(formatTime(69.904)).toBe('1:09.904');
    expect(formatTime(59.9999)).toBe('0:59.999');
    expect(formatTime(125.26, 1)).toBe('2:05.2');
  });

  it('picks the most important message', () => {
    const snapshot = createSnapshot(1, new EventQueue());
    snapshot.raceState = RaceState.COUNTDOWN;
    snapshot.countdown = 2;
    expect(message(snapshot)[0]).toBe('2');
    snapshot.raceState = RaceState.RACING;
    expect(message(snapshot)[0]).toBe('GO');
    snapshot.karts[0].totalTime = 30;
    snapshot.player.lapTime = 30;
    expect(message(snapshot)).toEqual(['', '']);
    snapshot.player.wrongWay = true;
    expect(message(snapshot)[0]).toBe('WRONG WAY');
    snapshot.raceState = RaceState.RESULTS;
    expect(message(snapshot)[1]).toContain('Press Enter');
  });
});

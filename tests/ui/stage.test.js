import { expect, it } from 'vitest';
import { computeLetterbox } from '../../src/ui/stage.js';

it.each([
  [1280, 720, { width: 1280, height: 720, left: 0, top: 0 }],
  [1920, 1080, { width: 1920, height: 1080, left: 0, top: 0 }],
  [2560, 1080, { width: 1920, height: 1080, left: 320, top: 0 }],
  [1080, 1920, { width: 1080, height: 608, left: 0, top: 656 }],
])('letterboxes %ix%i', (w, h, expected) => {
  expect(computeLetterbox(w, h, {})).toMatchObject(expected);
});

it('never produces an empty canvas', () => {
  expect(computeLetterbox(0, 0, {})).toMatchObject({ width: 1, height: 1 });
});

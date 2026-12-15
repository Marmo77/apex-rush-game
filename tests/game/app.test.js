import { expect, it, vi } from 'vitest';
import { App, PauseReason } from '../../src/game/app.js';

it('toggles user pause and resumes from auto-pause', () => {
  const app = new App();
  app.onPauseChange = vi.fn();
  app.togglePause();
  expect(app.paused).toBe(true);
  app.pause(PauseReason.AUTO);
  app.togglePause();
  expect(app.paused).toBe(false);
  expect(app.onPauseChange.mock.calls).toEqual([[1], [3], [0]]);
});

it('cannot resume while the context is lost and stays paused after restore', () => {
  const app = new App();
  app.pause(PauseReason.CONTEXT);
  app.togglePause();
  app.resume();
  expect(app.paused).toBe(true);
  app.contextRestored();
  expect(app.pauseMask).toBe(PauseReason.AUTO);
  app.resume();
  expect(app.paused).toBe(false);
});

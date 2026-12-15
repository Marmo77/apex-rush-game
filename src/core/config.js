// @ts-check
import rawTuning from '../../data/tuning.json' with { type: 'json' };
import { STEP } from './constants.js';

/** @typedef {typeof rawTuning} Tuning */

/**
 * Throws when tuning data is unusable: wrong step or any non-finite number.
 * @param {Tuning} data
 */
export function validateTuning(data) {
  if (!(Math.abs(data.step - STEP) < 1e-6)) {
    throw new Error(`tuning.json step ${data.step} does not match STEP ${STEP}`);
  }
  assertFinite(data, 'tuning');
  return data;
}

/** @param {unknown} value @param {string} path */
function assertFinite(value, path) {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`${path} is not a finite number`);
  }
  if (value === null || value === undefined) throw new Error(`${path} is missing`);
  if (typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) assertFinite(child, `${path}.${key}`);
  }
}

/** Copies values in place, so every module keeps its references. @param {any} target @param {any} source */
export function mergeTuning(target, source) {
  for (const key of Object.keys(source)) {
    if (source[key] !== null && typeof source[key] === 'object' && target[key]) {
      mergeTuning(target[key], source[key]);
    } else target[key] = source[key];
  }
}

/** Physics constants, single source of truth: data/tuning.json. */
export const tuning = validateTuning(rawTuning);

// Dev server only: edits of tuning.json apply without restarting the run.
if (import.meta.hot) {
  import.meta.hot.accept('../../data/tuning.json', (/** @type {any} */ module) => {
    if (module) mergeTuning(tuning, validateTuning(module.default));
  });
}

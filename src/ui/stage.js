// @ts-check
import { STAGE_HEIGHT, STAGE_WIDTH } from '../core/constants.js';

/** @typedef {{scale:number, width:number, height:number, left:number, top:number}} Letterbox */

/**
 * Largest centred 16:9 rectangle inside a window, in whole CSS pixels.
 * @param {number} windowWidth @param {number} windowHeight @param {Letterbox} out
 */
export function computeLetterbox(windowWidth, windowHeight, out) {
  const scale = Math.min(windowWidth / STAGE_WIDTH, windowHeight / STAGE_HEIGHT);
  out.scale = scale;
  out.width = Math.max(1, Math.round(STAGE_WIDTH * scale));
  out.height = Math.max(1, Math.round(STAGE_HEIGHT * scale));
  out.left = Math.floor((windowWidth - out.width) / 2);
  out.top = Math.floor((windowHeight - out.height) / 2);
  return out;
}

/**
 * Letterboxed viewport: the canvas fills it at native resolution, the UI stage is a
 * 1920x1080 plane scaled by transform. Resize events only mark it dirty; the main loop
 * applies the layout at most once per frame.
 */
export class Stage {
  /** @param {HTMLElement} viewport @param {HTMLElement} plane */
  constructor(viewport, plane) {
    this.viewport = viewport;
    this.plane = plane;
    this.dirty = true;
    /** @type {Letterbox} */
    this.box = { scale: 1, width: 1, height: 1, left: 0, top: 0 };
    window.addEventListener('resize', () => {
      this.dirty = true;
    });
  }

  /** Applies a pending layout. Returns true when the size may have changed. */
  apply() {
    if (!this.dirty) return false;
    this.dirty = false;
    const box = computeLetterbox(window.innerWidth, window.innerHeight, this.box);
    const { style } = this.viewport;
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
    style.transform = `translate(${box.left}px, ${box.top}px)`;
    this.plane.style.transform = `scale(${box.scale})`;
    return true;
  }
}

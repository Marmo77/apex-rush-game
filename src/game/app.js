// @ts-check

/** Independent reasons to be paused; the app runs only when none is set. */
export const PauseReason = Object.freeze({
  USER: 1, // player pressed pause
  AUTO: 2, // window lost focus or tab was hidden
  CONTEXT: 4, // WebGL context is lost
});

/** Application shell state. Screens and the race session join in later phases. */
export class App {
  constructor() {
    this.pauseMask = 0;
    /** Called only when the mask changes. @type {((mask:number) => void) | null} */
    this.onPauseChange = null;
  }

  get paused() {
    return this.pauseMask !== 0;
  }

  /** @param {number} mask */
  setMask(mask) {
    if (mask === this.pauseMask) return;
    this.pauseMask = mask;
    this.onPauseChange?.(mask);
  }

  /** @param {number} reason */
  pause(reason) {
    this.setMask(this.pauseMask | reason);
  }

  /** Player intent to continue. Ignored while the graphics context is gone. */
  resume() {
    if ((this.pauseMask & PauseReason.CONTEXT) === 0) this.setMask(0);
  }

  togglePause() {
    if (this.paused) this.resume();
    else this.pause(PauseReason.USER);
  }

  /** Context is back: stay paused so that the player resumes consciously. */
  contextRestored() {
    this.setMask((this.pauseMask & ~PauseReason.CONTEXT) | PauseReason.AUTO);
  }
}

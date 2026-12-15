// @ts-check
/** Fixed simulation step [s]. Frozen. */
export const STEP = 1 / 120;
/** Max simulation steps executed per rendered frame. */
export const MAX_STEPS_PER_FRAME = 6;
/** Longest frame time accepted by the loop [s]; longer gaps are clamped. */
export const MAX_FRAME_DT = 0.1;

/** Virtual UI canvas, 16:9 [px]. */
export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

/** Upper bound for devicePixelRatio (fill-rate guard). */
export const MAX_PIXEL_RATIO = 1.5;

/** Event ring buffer capacity; must be a power of two. */
export const EVENT_CAPACITY = 256;

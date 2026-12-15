// @ts-check
import { EVENT_CAPACITY } from './constants.js';

/** @typedef {{type:number, kart:number, a:number, b:number, c:number}} GameEvent */

/**
 * Preallocated ring buffer of gameplay events. Lives for one rendered frame:
 * sim pushes, render/ui/audio read via `count` + `at(i)`, main calls `clear()`.
 * On overflow the oldest event is dropped and counted in `dropped`.
 */
export class EventQueue {
  /** @param {number} [capacity] power of two */
  constructor(capacity = EVENT_CAPACITY) {
    if (capacity < 1 || (capacity & (capacity - 1)) !== 0) {
      throw new Error(`EventQueue capacity must be a power of two, got ${capacity}`);
    }
    this.mask = capacity - 1;
    this.head = 0;
    this.count = 0;
    this.dropped = 0;
    /** @type {GameEvent[]} */
    this.slots = [];
    for (let i = 0; i < capacity; i++) this.slots.push({ type: 0, kart: -1, a: 0, b: 0, c: 0 });
  }

  /**
   * @hot
   * @param {number} type EventType
   * @param {number} [kart] kart index or -1
   * @param {number} [a] @param {number} [b] @param {number} [c]
   */
  push(type, kart = -1, a = 0, b = 0, c = 0) {
    const slot = this.slots[(this.head + this.count) & this.mask];
    if (this.count > this.mask) {
      this.head = (this.head + 1) & this.mask;
      this.dropped++;
    } else {
      this.count++;
    }
    slot.type = type;
    slot.kart = kart;
    slot.a = a;
    slot.b = b;
    slot.c = c;
  }

  /** i-th oldest event (0..count-1). Do not retain the reference. @hot @param {number} i */
  at(i) {
    return this.slots[(this.head + i) & this.mask];
  }

  /** @hot */
  clear() {
    this.head = 0;
    this.count = 0;
  }
}

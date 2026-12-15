// @ts-check

/**
 * Fixed-size object pool. Everything is created up front; acquire/release never allocate.
 * @template {object} T
 */
export class Pool {
  /** @param {(index:number) => T} create @param {number} size */
  constructor(create, size) {
    /** @type {T[]} */
    this.items = [];
    for (let i = 0; i < size; i++) this.items.push(create(i));
    this.free = new Int32Array(size);
    this.live = new Uint8Array(size);
    this.freeCount = 0;
    this.reset();
  }

  /** Index of a free item, or -1 when exhausted. Use `items[index]`. @hot */
  acquire() {
    if (this.freeCount === 0) return -1;
    const index = this.free[--this.freeCount];
    this.live[index] = 1;
    return index;
  }

  /** Returns an item; releasing a free or invalid index is a no-op. @hot @param {number} index */
  release(index) {
    if (this.live[index] !== 1) return;
    this.live[index] = 0;
    this.free[this.freeCount++] = index;
  }

  /** Releases everything; lowest indices are handed out first. */
  reset() {
    const n = this.items.length;
    for (let i = 0; i < n; i++) this.free[i] = n - 1 - i;
    this.live.fill(0);
    this.freeCount = n;
  }
}

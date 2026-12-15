// @ts-check
// Nitro tank and the prompt to use it.

export class NitroGauge {
  /** @param {HTMLElement} root @param {number} minCharge smallest usable charge, 0..1 */
  constructor(root, minCharge) {
    this.root = root;
    this.fill = /** @type {HTMLElement} */ (root.querySelector('[data-fill]'));
    this.minCharge = minCharge;
    this.shown = -1;
  }

  /** @hot @param {import('../sim/snapshot.js').Snapshot} snapshot */
  update(snapshot) {
    const charge = Math.round(snapshot.karts[snapshot.playerIdx].nitro * 100);
    if (charge === this.shown) return;
    this.show(charge);
  }

  /** @param {number} charge percent */
  show(charge) {
    this.shown = charge;
    this.fill.style.transform = `scaleX(${charge / 100})`;
    this.root.classList.toggle('is-ready', charge >= this.minCharge * 100);
  }
}

// @ts-check

const REFRESH_MS = 250;

/** Developer overlay (F3 or ?debug=1). Text is rebuilt 4x per second, only while visible. */
export class DebugOverlay {
  /**
   * @param {HTMLElement} element
   * @param {import('./frame-stats.js').FrameStats} stats
   * @param {import('../renderer.js').GameRenderer} renderer
   */
  constructor(element, stats, renderer) {
    this.element = element;
    this.stats = stats;
    this.renderer = renderer;
    this.visible = false;
    this.nextRefresh = 0;
  }

  toggle() {
    this.visible = !this.visible;
    this.element.hidden = !this.visible;
    this.nextRefresh = 0;
  }

  /** @hot @param {number} nowMs @param {import('../../core/input/input-frame.js').InputFrame} input @param {import('../../sim/snapshot.js').Snapshot} snapshot */
  update(nowMs, input, snapshot) {
    if (!this.visible || nowMs < this.nextRefresh) return;
    this.nextRefresh = nowMs + REFRESH_MS;
    this.refresh(input, snapshot);
  }

  /** @param {import('../../core/input/input-frame.js').InputFrame} input @param {import('../../sim/snapshot.js').Snapshot} snapshot */
  refresh(input, snapshot) {
    const { stats, renderer } = this;
    stats.compute();
    const { render, memory } = renderer.three.info;
    const { domElement } = renderer.three;
    const heap = /** @type {any} */ (performance).memory?.usedJSHeapSize;
    const { player } = snapshot;
    const flags = [
      player.offroad && 'OFFROAD',
      player.airborne && 'AIR',
      player.boostT01 > 0 && 'BOOST',
    ];
    this.element.textContent = [
      `FPS     ${stats.avg > 0 ? (1000 / stats.avg).toFixed(1) : '-'}`,
      `frame   ${stats.avg.toFixed(2)} ms  p95 ${stats.p95.toFixed(2)}`,
      `sim     ${stats.simMs.toFixed(3)} ms`,
      `render  ${stats.renderMs.toFixed(3)} ms`,
      `draws   ${render.calls}  tris ${render.triangles}`,
      `geo/tex ${memory.geometries}/${memory.textures}`,
      `heap    ${heap ? (heap / 1048576).toFixed(1) : 'n/a'} MB`,
      `buffer  ${domElement.width}x${domElement.height} @${renderer.pixelRatio.toFixed(2)}`,
      `input   steer ${input.steer.toFixed(2)} thr ${input.throttle.toFixed(2)} brk ${input.brake.toFixed(2)}${input.drift ? ' DRIFT' : ''}`,
      `kart    ${(player.speedMps * 3.6).toFixed(0)} km/h  s ${snapshot.karts[0].s.toFixed(0)} m  S${player.sector + 1}`,
      `drift   T${player.driftTier} ${(player.driftCharge01 * 100).toFixed(0)}%  ${flags.filter(Boolean).join(' ')}`,
    ].join('\n');
  }
}

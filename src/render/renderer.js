// @ts-check
import { NeutralToneMapping, PCFShadowMap, WebGLRenderer } from 'three';
import { MAX_PIXEL_RATIO } from '../core/constants.js';
import { ResolutionGovernor } from './resolution-governor.js';

const CLEAR_COLOR = 0x07080b; // --ar-ink-0

/** Owns the WebGL2 renderer and its context lifecycle. */
export class GameRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{onContextLost: () => void, onContextRestored: () => void}} hooks
   */
  constructor(canvas, hooks) {
    this.contextLost = false;
    this.pixelRatio = 1;
    this.governor = new ResolutionGovernor();
    this.box = { width: 1, height: 1, ratio: 1 };
    this.three = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.three.setClearColor(CLEAR_COLOR, 1);
    this.three.toneMapping = NeutralToneMapping;
    this.three.shadowMap.enabled = true;
    this.three.shadowMap.type = PCFShadowMap;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // required, otherwise the browser never restores it
      this.contextLost = true;
      hooks.onContextLost();
    });
    // Three.js re-initialises its GL state and re-uploads resources from JS data on restore.
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      hooks.onContextRestored();
    });
  }

  /** @param {number} cssWidth @param {number} cssHeight @param {number} devicePixelRatio */
  resize(cssWidth, cssHeight, devicePixelRatio) {
    Object.assign(this.box, { width: cssWidth, height: cssHeight, ratio: devicePixelRatio });
    this.pixelRatio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO) * this.governor.scale;
    // Three floors width * ratio, which loses a pixel when the ratio is e.g. 0.99999.
    const width = Math.max(1, Math.round(cssWidth * this.pixelRatio));
    const height = Math.max(1, Math.round(cssHeight * this.pixelRatio));
    this.three.setSize(width, height, false); // CSS size is owned by ui/stage
  }

  /** Adapts the resolution to the measured frame time. @hot @param {number} frameMs */
  regulate(frameMs) {
    if (!this.governor.push(frameMs)) return;
    this.resize(this.box.width, this.box.height, this.box.ratio);
  }

  /** @hot @param {any} scene @param {any} camera */
  draw(scene, camera) {
    if (!this.contextLost) this.three.render(scene, camera);
  }
}

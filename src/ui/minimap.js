// @ts-check
// Map of the whole lap with one dot per kart. Karts are addressed by index only, so network
// players will appear here without changes.

const WIDTH = 340; // stage px
const PADDING = 26;
const REFRESH_S = 1 / 30;
const ROAD_STEP = 3; // samples between path points

/** @typedef {import('../sim/track/spec-compiler.js').Track} Track */

/** World to map pixels, north up. @param {Track} track */
export function mapTransform(track) {
  const { x, z } = track.samples;
  const [x0, x1] = [Math.min(...x), Math.max(...x)];
  const [z0, z1] = [Math.min(...z), Math.max(...z)];
  const scale = (WIDTH - 2 * PADDING) / Math.max(x1 - x0, z1 - z0);
  return {
    scale,
    width: (x1 - x0) * scale + 2 * PADDING,
    height: (z1 - z0) * scale + 2 * PADDING,
    offsetX: PADDING - x0 * scale,
    offsetY: PADDING - z0 * scale,
  };
}

export class Minimap {
  /** @param {HTMLElement} root @param {Track} track @param {string[]} colors CSS colour per kart @param {number} playerIdx */
  constructor(root, track, colors, playerIdx) {
    this.map = mapTransform(track);
    this.wait = 0;
    const { width, height } = this.map;
    root.style.width = `${width}px`;
    root.style.height = `${height}px`;
    const road = this.roadPath(track);
    const gates = track.markers.gates.map((gate) => this.tick(track, gate.s, 'map-gate'));
    root.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <path class="map-edge" d="${road}"/><path class="map-road" d="${road}"/>
      ${gates.join('')}${this.tick(track, track.startLineS, 'map-start')}</svg>`;
    this.dots = colors.map((color, i) => {
      const dot = document.createElement('i');
      dot.className = i === playerIdx ? 'map-dot map-player' : 'map-dot';
      dot.style.background = color;
      root.append(dot);
      return dot;
    });
  }

  /** @param {number} x @param {number} z */
  point(x, z) {
    const { scale, offsetX, offsetY } = this.map;
    return `${(x * scale + offsetX).toFixed(1)} ${(z * scale + offsetY).toFixed(1)}`;
  }

  /** @param {Track} track */
  roadPath(track) {
    const { x, z, count } = track.samples;
    const points = [];
    for (let i = 0; i < count; i += ROAD_STEP) points.push(this.point(x[i], z[i]));
    return `M${points.join('L')}Z`;
  }

  /** Line across the road. @param {Track} track @param {number} s @param {string} name */
  tick(track, s, name) {
    const { x, z, step, count } = track.samples;
    const i = Math.round(s / step) % count;
    const next = (i + 1) % count;
    const reach = 11 / (this.map.scale * Math.hypot(x[next] - x[i], z[next] - z[i]));
    const [dx, dz] = [(z[next] - z[i]) * reach, (x[i] - x[next]) * reach];
    const d = `M${this.point(x[i] - dx, z[i] - dz)}L${this.point(x[i] + dx, z[i] + dz)}`;
    return `<path class="${name}" d="${d}"/>`;
  }

  /** @hot @param {import('../sim/snapshot.js').Snapshot} snapshot @param {number} dt */
  update(snapshot, dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = REFRESH_S;
    this.refresh(snapshot);
  }

  /** @param {import('../sim/snapshot.js').Snapshot} snapshot */
  refresh(snapshot) {
    const { scale, offsetX, offsetY } = this.map;
    for (let i = 0; i < this.dots.length; i++) {
      const k = snapshot.karts[i];
      const x = k.x * scale + offsetX;
      const y = k.z * scale + offsetY;
      const { style } = this.dots[i];
      style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      style.opacity = k.ghosting ? '0.45' : '1';
    }
  }
}

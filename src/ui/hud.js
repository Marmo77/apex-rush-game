// @ts-check
// Race HUD: position, lap and clock, speedometer. The minimap and the nitro tank are
// separate modules. Text is written only when it changes; the clock at most every 50 ms.
import { formatTime } from './format.js';

const ARC = 270; // degrees of the speedometer dial
const ARC_LENGTH = 1000; // pathLength of the dial, so the dash offset is a plain share
const TOP_KMH = 180; // full dial
const CLOCK_S = 0.05;
const FLASH_MS = 700;

/** @param {HTMLElement} root @param {string} name */
const part = (root, name) => /** @type {HTMLElement} */ (root.querySelector(`[data-${name}]`));

/** SVG arc of `ARC` degrees, open at the bottom. @param {number} r */
function dialPath(r) {
  const a0 = ((90 + (360 - ARC) / 2) * Math.PI) / 180;
  const a1 = a0 + (ARC * Math.PI) / 180;
  const p = (/** @type {number} */ a) =>
    `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  return `M${p(a0)}A${r} ${r} 0 1 1 ${p(a1)}`;
}

export class Hud {
  /** @param {HTMLElement} root */
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="hud-place"><span class="hud-place-no fun ar-num" data-place></span><span class="hud-place-of fun ar-num" data-of></span></div>
      <div class="hud-lap"><span class="hud-lap-label" data-lap></span><span class="hud-clock fun ar-num" data-clock></span><span class="hud-best ar-num" data-best></span></div>
      <div class="hud-speed">
        <svg viewBox="-120 -120 240 240" aria-hidden="true">
          <path class="hud-dial-track" d="${dialPath(100)}" pathLength="${ARC_LENGTH}"/>
          <path class="hud-dial" data-dial d="${dialPath(100)}" pathLength="${ARC_LENGTH}"/>
        </svg>
        <span class="hud-kmh fun ar-num" data-kmh></span><span class="hud-unit">km/h</span>
      </div>`;
    this.place = part(root, 'place');
    this.of = part(root, 'of');
    this.lap = part(root, 'lap');
    this.clock = part(root, 'clock');
    this.best = part(root, 'best');
    this.kmh = part(root, 'kmh');
    this.dial = part(root, 'dial');
    this.speedBox = /** @type {HTMLElement} */ (root.querySelector('.hud-speed'));
    this.placeBox = /** @type {HTMLElement} */ (root.querySelector('.hud-place'));
    this.shown = { place: -1, count: -1, lap: -1, laps: -1, kmh: -1, boost: false, best: -1 };
    this.nextClock = 0;
  }

  /** Forgets shown values, so that the next update writes everything. */
  reset() {
    Object.assign(this.shown, {
      place: -1,
      count: -1,
      lap: -1,
      laps: -1,
      kmh: -1,
      boost: false,
      best: -1,
    });
    this.nextClock = 0;
  }

  /** @param {boolean} visible */
  setVisible(visible) {
    this.root.hidden = !visible;
    if (visible) this.reset();
  }

  /** @hot @param {import('../sim/snapshot.js').Snapshot} snapshot */
  update(snapshot) {
    if (this.root.hidden) return;
    const k = snapshot.karts[snapshot.playerIdx];
    const s = this.shown;
    const count = snapshot.karts.length;
    if (k.place !== s.place || count !== s.count) this.showPlace(k.place, count);
    const lap = Math.min(Math.max(1, k.lap), snapshot.lapsTotal);
    if (lap !== s.lap || snapshot.lapsTotal !== s.laps) this.showLap(lap, snapshot.lapsTotal);
    if (k.bestLap !== s.best) this.showBest(k.bestLap);
    if (snapshot.t >= this.nextClock) {
      this.nextClock = snapshot.t + CLOCK_S;
      this.clock.textContent = formatTime(k.finished ? k.totalTime : snapshot.player.lapTime);
    }
    this.showSpeed(snapshot.player.speedMps, k.boosting);
  }

  /** @param {number} lap @param {number} laps */
  showLap(lap, laps) {
    this.shown.lap = lap;
    this.shown.laps = laps;
    this.lap.textContent = `Lap ${lap}/${laps}`;
  }

  /** @param {number} best s */
  showBest(best) {
    this.shown.best = best;
    this.best.textContent = best > 0 ? `Best ${formatTime(best)}` : 'Best -:--.---';
  }

  /** @param {number} place @param {number} count */
  showPlace(place, count) {
    const better = this.shown.place > 0 && place < this.shown.place;
    this.shown.place = place;
    this.shown.count = count;
    this.place.textContent = String(place);
    this.of.textContent = `/${count}`;
    if (better) this.placeBox.animate([{ color: '#d7ff2e' }, { color: '#f3f1ea' }], FLASH_MS);
  }

  /** @hot @param {number} mps @param {boolean} boost */
  showSpeed(mps, boost) {
    const kmh = Math.round(Math.abs(mps) * 3.6);
    if (kmh !== this.shown.kmh) {
      this.shown.kmh = kmh;
      this.kmh.textContent = String(kmh);
      const share = Math.min(1, kmh / TOP_KMH);
      this.dial.style.strokeDashoffset = String(ARC_LENGTH * (1 - share));
    }
    if (boost !== this.shown.boost) {
      this.shown.boost = boost;
      this.speedBox.classList.toggle('is-boost', boost);
    }
  }
}

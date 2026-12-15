// @ts-check
// Centre messages of the race: countdown, GO, wrong way, lap times, finish. The HUD shows the rest.
import { RaceState } from '../core/enums.js';
import { formatTime } from './format.js';

const REFRESH_S = 0.1; // clock text
const GO_S = 1;
const LAP_FLASH_S = 2.5;

/** @typedef {import('../sim/snapshot.js').Snapshot} Snapshot */

export class RaceNotice {
  /** @param {HTMLElement} element */
  constructor(element) {
    const part = (/** @type {string} */ name) =>
      /** @type {HTMLElement} */ (element.querySelector(`[data-${name}]`));
    this.big = part('big');
    this.detail = part('detail');
    this.nextRefresh = 0;
    this.lastState = -1;
  }

  /** Rebuilds text ten times per second and on state changes. @hot @param {Snapshot} snapshot */
  update(snapshot) {
    if (snapshot.raceState === this.lastState && snapshot.t < this.nextRefresh) return;
    this.lastState = snapshot.raceState;
    this.nextRefresh = snapshot.t + REFRESH_S;
    this.refresh(snapshot);
  }

  /** @param {Snapshot} snapshot */
  refresh(snapshot) {
    const [big, detail] = message(snapshot);
    setText(this.big, big);
    setText(this.detail, detail);
  }
}

/** @param {HTMLElement} element @param {string} text */
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/** Centre message: [headline, detail]. @param {Snapshot} snapshot @returns {[string, string]} */
export function message(snapshot) {
  const { player, raceState, countdown } = snapshot;
  const k = snapshot.karts[snapshot.playerIdx];
  if (raceState === RaceState.COUNTDOWN) return [String(countdown), ''];
  if (raceState < RaceState.COUNTDOWN) return ['GET READY', ''];
  if (raceState >= RaceState.FINISHED) {
    const total = k.dnf ? 'Did not finish' : `Total ${formatTime(k.totalTime)}`;
    const retry = raceState === RaceState.RESULTS ? '\nPress Enter to race again' : '';
    return ['FINISH', `${total}\nBest lap ${formatTime(k.bestLap)}${retry}`];
  }
  if (player.wrongWay) return ['WRONG WAY', 'Hold R to get back on track'];
  if (k.totalTime < GO_S) return ['GO', ''];
  if (k.lastLap > 0 && player.lapTime < LAP_FLASH_S) {
    const label = k.lastLap === k.bestLap ? 'Best lap' : 'Lap time';
    return ['', `${label} ${formatTime(k.lastLap)}`];
  }
  return ['', ''];
}

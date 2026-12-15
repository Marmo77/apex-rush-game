// @ts-check
// End of the race: standings with portraits, then race again or back to the lobby.
import { formatTime } from './format.js';

/** @typedef {import('./lobby.js').Driver} Driver */

export class Results {
  /**
   * @param {HTMLElement} root
   * @param {Driver[]} drivers
   * @param {{onAgain: () => void, onLobby: () => void}} handlers
   */
  constructor(root, drivers, handlers) {
    this.root = root;
    this.drivers = drivers;
    this.handlers = handlers;
    root.innerHTML = `
      <h1 class="results-title fun" data-title></h1>
      <ol class="results-table" data-table></ol>
      <div class="results-actions">
        <button type="button" class="go fun" data-again>Race again</button>
        <button type="button" class="results-back fun" data-lobby>Change driver</button>
      </div>
      <p class="lobby-hints"><kbd>Enter</kbd> race again <kbd>Esc</kbd> lobby</p>`;
    const q = (/** @type {string} */ name) =>
      /** @type {HTMLElement} */ (root.querySelector(`[data-${name}]`));
    this.title = q('title');
    this.table = q('table');
    this.again = /** @type {HTMLButtonElement} */ (q('again'));
    this.again.addEventListener('click', () => this.leave(handlers.onAgain));
    q('lobby').addEventListener('click', () => this.leave(handlers.onLobby));
    this.onKey = this.onKey.bind(this);
  }

  /**
   * @param {import('../sim/snapshot.js').Snapshot} snapshot
   * @param {number[]} seats driver of each kart
   * @param {string[]} portraits image URL per driver
   * @param {string[]} colors CSS team colour per driver
   */
  show(snapshot, seats, portraits, colors) {
    const karts = snapshot.karts.slice().sort((a, b) => a.place - b.place);
    const me = snapshot.karts[snapshot.playerIdx];
    this.title.textContent = me.place === 1 ? 'Winner!' : `${ordinal(me.place)} place`;
    this.table.replaceChildren(
      ...karts.map((k, row) => {
        const driver = seats[k.id];
        const li = document.createElement('li');
        li.className = k.id === snapshot.playerIdx ? 'results-row is-player' : 'results-row';
        li.style.setProperty('--team', colors[driver]);
        li.style.setProperty('--i', String(row));
        const time = k.dnf || !k.finished ? 'DNF' : formatTime(k.totalTime);
        const best = k.bestLap > 0 ? formatTime(k.bestLap) : '-';
        li.innerHTML = `<span class="results-place fun ar-num">${k.place}</span>
          <img class="results-face" alt="" src="${portraits[driver] ?? ''}">
          <span class="results-name">${this.drivers[driver].name}</span>
          <span class="results-time ar-num">${time}</span>
          <span class="results-best ar-num">best ${best}</span>`;
        return li;
      })
    );
    this.root.hidden = false;
    window.addEventListener('keydown', this.onKey);
    this.again.focus({ preventScroll: true });
  }

  hide() {
    this.root.hidden = true;
    window.removeEventListener('keydown', this.onKey);
  }

  /** @param {() => void} then */
  leave(then) {
    if (this.root.hidden) return;
    this.hide();
    then();
  }

  /** @param {KeyboardEvent} e */
  onKey(e) {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      this.leave(this.handlers.onAgain);
    } else if (e.code === 'Escape' || e.code === 'Backspace') {
      this.leave(this.handlers.onLobby);
    }
  }
}

/** @param {number} n */
export function ordinal(n) {
  const suffix =
    n % 10 === 1 && n !== 11
      ? 'st'
      : n % 10 === 2 && n !== 12
        ? 'nd'
        : n % 10 === 3 && n !== 13
          ? 'rd'
          : 'th';
  return `${n}${suffix}`;
}

// @ts-check
// Lobby: pick an animal, the number of racers and laps, then race. Portraits are rendered by the
// game itself (game/portraits.js) and arrive after the first frame.

/** @typedef {{id:string, name:string, title:string, gag:string}} Driver */
/** @typedef {{driver:number, racers:number, laps:number}} LobbyChoice */

export const LAP_OPTIONS = Object.freeze([1, 3, 5]);
export const RACER_OPTIONS = Object.freeze([2, 4, 6, 8]);
const COLUMNS = 4;

/** @param {string} tag @param {string} className @param {string} [text] */
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {string} text */
const button = (text) => {
  const b = /** @type {HTMLButtonElement} */ (el('button', 'chip ar-num', text));
  b.type = 'button';
  return b;
};

/** Next value of a list, wrapping. @param {readonly number[]} list @param {number} value */
export const cycle = (list, value) => list[(list.indexOf(value) + 1) % list.length];

export class Lobby {
  /**
   * @param {HTMLElement} root
   * @param {Driver[]} drivers
   * @param {string[]} colors CSS team colour per driver
   * @param {{onPick: (driver:number) => void, onStart: (choice:LobbyChoice) => void}} handlers
   */
  constructor(root, drivers, colors, handlers) {
    this.root = root;
    this.drivers = drivers;
    this.colors = colors;
    this.handlers = handlers;
    /** @type {LobbyChoice} */
    this.choice = { driver: 3, racers: 8, laps: 3 };
    const brand = el('header', 'lobby-brand');
    brand.append(el('p', 'lobby-kicker', 'Clover Isle · Farm Grand Prix'));
    brand.append(el('h1', 'lobby-title fun', 'Apex Rush'));
    const pick = el('section', 'lobby-pick');
    pick.append(el('h2', 'lobby-heading fun', 'Choose your driver'));
    /** @type {HTMLImageElement[]} */
    this.faces = [];
    this.cards = drivers.map((driver, i) => this.card(driver, i));
    const grid = el('div', 'lobby-cards');
    grid.append(...this.cards);
    pick.append(grid);
    this.name = el('h2', 'lobby-name fun');
    this.gag = el('p', 'lobby-gag');
    this.go = /** @type {HTMLButtonElement} */ (el('button', 'go fun', 'Race!'));
    this.go.type = 'button';
    this.go.addEventListener('click', () => this.start());
    this.detail = el('section', 'lobby-detail');
    this.detail.append(this.name, this.gag);
    this.racerChips = this.option('Racers', RACER_OPTIONS, (n) => this.set({ racers: n }));
    this.lapChips = this.option('Laps', LAP_OPTIONS, (n) => this.set({ laps: n }));
    this.detail.append(this.go);
    const hints = el('p', 'lobby-hints');
    hints.innerHTML =
      '<kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> driver <kbd>P</kbd> racers <kbd>L</kbd> laps <kbd>Enter</kbd> race';
    root.append(brand, pick, this.detail, hints);
    this.onKey = this.onKey.bind(this);
    this.render();
  }

  /** @param {Driver} driver @param {number} i */
  card(driver, i) {
    const card = /** @type {HTMLButtonElement} */ (el('button', 'lobby-card'));
    card.type = 'button';
    card.style.setProperty('--team', this.colors[i]);
    card.style.setProperty('--i', String(i));
    const face = /** @type {HTMLImageElement} */ (el('img', 'lobby-face'));
    face.alt = '';
    this.faces.push(face);
    card.append(el('span', 'lobby-card-no fun ar-num', String(i + 1)), face);
    card.append(
      el('span', 'lobby-card-name fun', driver.name),
      el('span', 'lobby-card-kind', driver.title)
    );
    card.addEventListener('click', () => this.pick(i));
    card.addEventListener('dblclick', () => this.start());
    return card;
  }

  /** Row of choice chips in the detail panel. @param {string} label @param {readonly number[]} list @param {(n:number) => void} set */
  option(label, list, set) {
    const line = el('div', 'lobby-option');
    line.append(el('span', 'lobby-label', label));
    const chips = list.map((n) => {
      const b = button(String(n));
      b.addEventListener('click', () => set(n));
      line.append(b);
      return b;
    });
    this.detail.append(line);
    return chips;
  }

  /** @param {string[]} urls image per driver */
  setPortraits(urls) {
    urls.forEach((url, i) => (this.faces[i].src = url));
  }

  /** @param {Partial<LobbyChoice>} [choice] */
  show(choice) {
    Object.assign(this.choice, choice);
    this.root.hidden = false;
    this.render();
    window.addEventListener('keydown', this.onKey);
    this.go.focus({ preventScroll: true });
  }

  hide() {
    this.root.hidden = true;
    window.removeEventListener('keydown', this.onKey);
  }

  /** @param {KeyboardEvent} e */
  onKey(e) {
    const n = this.drivers.length;
    /** @type {Record<string, number>} */
    const moves = {
      ArrowLeft: -1,
      KeyA: -1,
      ArrowRight: 1,
      KeyD: 1,
      ArrowUp: -COLUMNS,
      KeyW: -COLUMNS,
      ArrowDown: COLUMNS,
      KeyS: COLUMNS,
    };
    if (e.code in moves) {
      e.preventDefault();
      this.pick((this.choice.driver + moves[e.code] + n) % n);
    } else if (e.code === 'KeyP') this.set({ racers: cycle(RACER_OPTIONS, this.choice.racers) });
    else if (e.code === 'KeyL') this.set({ laps: cycle(LAP_OPTIONS, this.choice.laps) });
    else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault(); // the focused button would fire a second time
      this.start();
    }
  }

  /** @param {number} driver */
  pick(driver) {
    if (driver === this.choice.driver) return;
    this.choice.driver = driver;
    this.render();
    this.handlers.onPick(driver);
  }

  /** @param {Partial<LobbyChoice>} change */
  set(change) {
    Object.assign(this.choice, change);
    this.render();
  }

  start() {
    if (this.root.hidden) return;
    this.hide();
    this.handlers.onStart({ ...this.choice });
  }

  render() {
    const { driver, racers, laps } = this.choice;
    const d = this.drivers[driver];
    this.name.textContent = d.name;
    this.gag.textContent = `${d.title}. ${d.gag}.`;
    this.root.style.setProperty('--team', this.colors[driver]);
    this.cards.forEach((card, i) => card.classList.toggle('is-active', i === driver));
    this.racerChips.forEach((b, i) => b.classList.toggle('is-active', RACER_OPTIONS[i] === racers));
    this.lapChips.forEach((b, i) => b.classList.toggle('is-active', LAP_OPTIONS[i] === laps));
  }
}

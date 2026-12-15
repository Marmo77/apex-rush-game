// @ts-check
// Composition root: the only module that knows every layer.
import './ui/styles/base.css';
import drivers from '../data/drivers.json' with { type: 'json' };
import trackSpec from '../data/track_farm_island.spec.json' with { type: 'json' };
import { FixedClock } from './core/clock.js';
import { tuning } from './core/config.js';
import { MAX_FRAME_DT } from './core/constants.js';
import { RaceState } from './core/enums.js';
import { EventQueue } from './core/events.js';
import { GamepadDevice } from './core/input/gamepad.js';
import { Keyboard } from './core/input/keyboard.js';
import { PlayerInput } from './core/input/player-input.js';
import { clamp } from './core/math.js';
import { App, PauseReason } from './game/app.js';
import { renderPortraits } from './render/portraits.js';
import { CameraRig } from './render/camera/camera-rig.js';
import { FrameStats } from './render/debug/frame-stats.js';
import { DebugOverlay } from './render/debug/overlay.js';
import { LIVERIES } from './render/models/palette.js';
import { GameRenderer } from './render/renderer.js';
import { GameScene } from './render/scene.js';
import { Race } from './sim/race/race-director.js';
import { createSnapshot } from './sim/snapshot.js';
import { compileTrack } from './sim/track/spec-compiler.js';
import { ErrorScreen } from './ui/error-screen.js';
import { Hud } from './ui/hud.js';
import { Lobby } from './ui/lobby.js';
import { Minimap } from './ui/minimap.js';
import { NitroGauge } from './ui/nitro-gauge.js';
import { PauseNotice } from './ui/pause-notice.js';
import { RaceNotice } from './ui/race-notice.js';
import { Results } from './ui/results.js';
import { Stage } from './ui/stage.js';

/** @param {string} id */
function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element;
}

/** Team colour of each driver, as CSS. */
const TEAM = LIVERIES.map(([body]) => `#${body.toString(16).padStart(6, '0')}`);

/** Screens around the race. */
const Mode = Object.freeze({ LOBBY: 0, RACE: 1, RESULTS: 2 });
const LOBBY_ORBIT = 0.18; // rad/s of the camera around the player's kart

/** Player first, then the other animals in order. @param {number} driver @param {number} racers */
const seating = (driver, racers) =>
  [driver, ...drivers.map((_, i) => i).filter((i) => i !== driver)].slice(0, racers);

/** @param {Stage} stage @param {Keyboard} keyboard @param {number} kartCount */
function createGame(stage, keyboard, kartCount) {
  const gamepad = new GamepadDevice();
  const input = new PlayerInput(keyboard, gamepad, tuning.respawn.resetHold);
  const app = new App();
  const notice = new PauseNotice(byId('pause-notice'), () => app.resume());
  app.onPauseChange = (mask) => {
    notice.show(mask);
    input.clearEdges();
  };
  const renderer = new GameRenderer(/** @type {HTMLCanvasElement} */ (byId('view')), {
    onContextLost: () => app.pause(PauseReason.CONTEXT),
    onContextRestored: () => {
      view.refreshEnvironment();
      app.contextRestored();
    },
  });
  const stats = new FrameStats();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const events = new EventQueue();
  const track = compileTrack(trackSpec);
  const race = new Race(track, events, { kartCount, rivals: true, show: true });
  const view = new GameScene(track, trackSpec.environment, renderer.three);
  const seats = seating(0, kartCount);
  return {
    track,
    seats,
    mode: /** @type {number} */ (Mode.RACE),
    races: 0,
    portraits: /** @type {string[]} */ ([]),
    hud: new Hud(byId('hud-core')),
    hudRoot: byId('hud'),
    lobby: /** @type {Lobby | null} */ (null),
    results: /** @type {Results | null} */ (null),
    input,
    app,
    renderer,
    stats,
    overlay: new DebugOverlay(byId('dev-overlay'), stats, renderer),
    stage,
    clock: new FixedClock(),
    events,
    race,
    snapshot: createSnapshot(race.entries.length, events, track.markers),
    raceNotice: new RaceNotice(byId('race-notice')),
    minimap: new Minimap(
      byId('minimap'),
      track,
      seats.map((d) => TEAM[d]),
      0
    ),
    nitroGauge: new NitroGauge(byId('nitro'), tuning.nitro.minCharge),
    view,
    camera: new CameraRig(reduceMotion),
    lastChoice: { driver: 3, racers: tuning.race.kartCount, laps: 3 },
    lastMs: performance.now(),
    padConnected: false,
    failed: false,
  };
}

/** @typedef {ReturnType<typeof createGame>} Game */

/** @param {Game} game */
function bindWindowEvents(game) {
  const autoPause = () => {
    game.input.release();
    game.app.pause(PauseReason.AUTO);
  };
  window.addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) autoPause();
  });
  window.addEventListener('gamepadconnected', () => {
    game.padConnected = true;
  });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F3') return;
    e.preventDefault(); // browser "find next"
    if (!e.repeat) game.overlay.toggle();
  });
}

/** Runs the due sim steps. @hot @param {Game} game @param {number} rawDt */
function simulate(game, rawDt) {
  const { race } = game;
  const input = race.inputs[game.snapshot.playerIdx];
  const frozen = game.app.paused || game.mode === Mode.LOBBY;
  const steps = frozen ? 0 : game.clock.advance(rawDt);
  for (let i = 0; i < steps; i++) {
    game.input.beginStep(input);
    if (input.camera) game.camera.nextMode();
    race.step();
  }
  race.fillSnapshot(game.snapshot, game.clock.alpha);
  if (game.mode === Mode.RACE && race.state === RaceState.RESULTS && game.results) {
    game.mode = Mode.RESULTS;
    game.hudRoot.hidden = true;
    game.results.show(game.snapshot, game.seats, game.portraits, TEAM);
  }
}

/** Seats the animals, builds a race with the lobby settings and goes. @param {Game} game @param {import('./ui/lobby.js').LobbyChoice} choice */
function startRace(game, choice) {
  game.seats = seating(choice.driver, choice.racers);
  game.races++;
  game.race = new Race(game.track, game.events, {
    kartCount: choice.racers,
    laps: choice.laps,
    rivals: true,
    show: true,
    seed: game.races,
  });
  game.snapshot = createSnapshot(choice.racers, game.events, game.track.markers);
  game.minimap = new Minimap(
    byId('minimap'),
    game.track,
    game.seats.map((d) => TEAM[d]),
    0
  );
  game.view.fleet.setDrivers(game.seats);
  game.lastChoice = choice;
  game.input.clearEdges();
  game.events.clear();
  game.mode = Mode.RACE;
  game.hudRoot.hidden = false;
  game.hud.setVisible(true);
}

/** @param {Game} game */
function openLobby(game) {
  game.mode = Mode.LOBBY;
  game.hudRoot.hidden = true;
  game.app.resume();
  game.view.fleet.setDrivers(seating(game.lastChoice.driver, game.snapshot.karts.length));
  game.lobby?.show(game.lastChoice);
}

/** Slow orbit around the player's kart behind the lobby. @hot @param {Game} game @param {number} nowMs */
function lobbyCamera(game, nowMs) {
  const k = game.snapshot.karts[game.snapshot.playerIdx];
  const a = 2.2 + Math.sin((nowMs / 1000) * LOBBY_ORBIT) * 0.9;
  const { camera } = game.camera;
  camera.position.set(k.x + Math.sin(a) * 5.2, k.y + 1.7, k.z + Math.cos(a) * 5.2);
  camera.lookAt(k.x, k.y + 0.6, k.z);
}

/** Lobby, results and portraits; only outside debug runs. @param {Game} game */
function attachScreens(game) {
  game.lobby = new Lobby(byId('lobby'), drivers, TEAM, {
    onPick: (driver) => game.view.fleet.setDrivers(seating(driver, game.snapshot.karts.length)),
    onStart: (choice) => startRace(game, choice),
  });
  game.results = new Results(byId('results'), drivers, {
    onAgain: () => startRace(game, game.lastChoice),
    onLobby: () => openLobby(game),
  });
  openLobby(game);
}

/** One rendered frame. @hot @param {Game} game @param {number} nowMs */
function runFrame(game, nowMs) {
  const rawDt = (nowMs - game.lastMs) / 1000;
  game.lastMs = nowMs;
  if (game.stage.apply()) {
    const { width, height } = game.stage.box;
    game.renderer.resize(width, height, window.devicePixelRatio);
  }
  if (!game.app.paused) game.renderer.regulate(rawDt * 1000);
  if (game.padConnected) game.input.gamepad.poll(navigator.getGamepads());
  if (game.input.consumePause() && game.mode === Mode.RACE) game.app.togglePause();

  const t0 = performance.now();
  simulate(game, rawDt);
  const t1 = performance.now();
  const input = game.race.inputs[game.snapshot.playerIdx];
  const dt = game.app.paused ? 0 : Math.min(rawDt, MAX_FRAME_DT);
  if (game.mode === Mode.LOBBY) lobbyCamera(game, nowMs);
  else if (dt > 0) game.camera.update(game.snapshot, dt, input.lookBack);
  game.view.update(game.snapshot, dt, game.camera.camera);
  game.renderer.draw(game.view.scene, game.camera.camera);
  const t2 = performance.now();

  game.stats.push(rawDt * 1000, t1 - t0, t2 - t1);
  if (game.lobby && game.portraits.length === 0) {
    game.portraits = renderPortraits(game.view, game.renderer.three, game.snapshot, drivers.length);
    game.lobby.setPortraits(game.portraits);
  }
  game.hud.update(game.snapshot);
  game.raceNotice.update(game.snapshot);
  game.minimap.update(game.snapshot, rawDt);
  game.nitroGauge.update(game.snapshot);
  game.overlay.update(nowMs, input, game.snapshot);
  game.events.clear();
}

function boot() {
  const stage = new Stage(byId('viewport'), byId('stage'));
  const keyboard = new Keyboard(window);
  const errorScreen = new ErrorScreen(byId('error-screen'));
  /** @type {Game | null} */
  let game = null;
  let failed = false;
  /** @param {unknown} error */
  const fail = (error) => {
    if (failed) return;
    failed = true;
    if (game) game.failed = true;
    keyboard.dispose(); // it would swallow Enter/Space on the error screen buttons
    errorScreen.show(error);
    // The main loop is dead, so the layout has to follow the window by itself.
    stage.apply();
    window.addEventListener('resize', () => stage.apply());
  };
  window.addEventListener('error', (e) => fail(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => fail(e.reason));

  const query = new URLSearchParams(location.search);
  const debug = query.get('debug') === '1';
  const karts = debug ? clamp(Number(query.get('karts') ?? 1), 1, 8) : tuning.race.kartCount;
  const running = createGame(stage, keyboard, karts);
  game = running;
  bindWindowEvents(running);
  if (debug) {
    running.overlay.toggle();
    /** @type {any} */ (window).__APEX__ = running; // automation hook, debug only
  }
  if (!debug || query.get('lobby') === '1') attachScreens(running);

  /** @param {number} nowMs */
  const loop = (nowMs) => {
    if (running.failed) return;
    runFrame(running, nowMs);
    requestAnimationFrame(loop); // last: an exception above stops the loop
  };
  requestAnimationFrame(loop);
}

boot();

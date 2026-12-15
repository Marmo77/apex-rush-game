// @ts-check
// Race rules on top of the physics world: phases, controls gating, results.
import { tuning } from '../../core/config.js';
import { STEP } from '../../core/constants.js';
import { EventType, RaceState } from '../../core/enums.js';
import { createInputFrame } from '../../core/input/input-frame.js';
import { clamp01 } from '../../core/math.js';
import { GhostDriver } from '../ai/ghost-driver.js';
import { RivalDriver } from '../ai/rival-driver.js';
import { Course, useNitro } from '../course/course.js';
import { WorldEvents } from '../course/world-events.js';
import { World } from '../world.js';
import { collideKarts } from './collisions.js';
import { updateLaps } from './lap-timer.js';
import { createRaceEntry, resetRaceEntry } from './race-entry.js';
import { updateRespawn } from './respawn.js';
import { chargeNitro } from './slipstream.js';
import { updateStandings } from './standings.js';
import { launch, trackThrottle } from './start-boost.js';
import { updateWrongWay } from './wrong-way.js';

const PLAYER = 0;

export class Race {
  /**
   * @param {import('../track/spec-compiler.js').Track} track
   * @param {import('../../core/events.js').EventQueue} events
   * @param {{kartCount?: number, laps?: number, rivals?: boolean, show?: boolean, seed?: number}} [options]
   */
  constructor(track, events, options = {}) {
    const { kartCount = 1, laps = tuning.race.laps } = options;
    this.track = track;
    this.events = events;
    this.laps = laps;
    this.world = new World(track, events, kartCount);
    /** Raw controls, filled by the owner before `step`; gated copies go to the world. */
    this.inputs = this.world.karts.map(() => createInputFrame());
    this.entries = this.world.karts.map(() => createRaceEntry());
    /** Kart indices, leader first. */
    this.order = new Int32Array(kartCount);
    this.autopilot = new GhostDriver(track);
    this.course = new Course(track, events, kartCount);
    /** Announced events of this race; off unless asked for, so rules can be tested alone. */
    this.show = new WorldEvents(track, events, options.show === true);
    /** Computer drivers of karts 1..n. @type {RivalDriver[]} */
    this.rivals = options.rivals
      ? this.inputs.slice(1).map((_, i) => new RivalDriver(this, i + 1))
      : [];
    this.seed = options.seed ?? 1;
    this.pace = tuning.rivals.pace.normal;
    this.steps = 0;
    this.state = /** @type {number} */ (RaceState.LOADING);
    this.stateT = 0;
    /** Seconds since GO. */
    this.time = 0;
    this.goStep = 0;
    this.restart();
  }

  /** Back to the grid with the same settings. */
  restart() {
    this.world.placeOnGrid();
    for (const k of this.world.karts) {
      k.nitro = k.towT = 0;
      k.weatherGrip = 1;
    }
    this.course.reset();
    this.show.reset(this.seed);
    for (const rival of this.rivals) rival.reset(this.seed, this.pace);
    this.entries.forEach((e, i) => {
      resetRaceEntry(e, this.world.karts[i].track.s, i + 1);
      this.order[i] = i;
    });
    this.time = 0;
    this.enter(RaceState.INTRO);
  }

  /** @hot @param {number} state */
  enter(state) {
    this.state = state;
    this.stateT = 0;
  }

  /** Countdown digit: 3, 2, 1, then 0. @hot */
  get countdown() {
    if (this.state !== RaceState.COUNTDOWN) return 0;
    return Math.ceil(tuning.race.countdownSeconds - this.stateT - STEP / 2);
  }

  /** Advances by exactly one STEP. @hot */
  step() {
    this.steps++;
    this.stateT += STEP;
    if (this.state < RaceState.RACING) this.stepPreRace();
    else this.stepRace();
  }

  /** @hot */
  stepPreRace() {
    const t = tuning.race;
    const { state } = this;
    const elapsed = this.stateT + STEP / 2;
    if (state === RaceState.INTRO && elapsed >= t.introSeconds) this.enter(RaceState.GRID);
    else if (state === RaceState.GRID && elapsed >= t.gridSeconds) {
      this.enter(RaceState.COUNTDOWN);
      this.events.push(EventType.COUNTDOWN, -1, this.countdown);
    } else if (state === RaceState.COUNTDOWN) this.stepCountdown();
  }

  /** @hot */
  stepCountdown() {
    const total = tuning.race.countdownSeconds;
    const untilGo = Math.max(0, total - this.stateT);
    for (let i = 0; i < this.rivals.length; i++) {
      this.rivals[i].ready(this.inputs[i + 1], untilGo);
    }
    for (let i = 0; i < this.entries.length; i++) {
      trackThrottle(this.entries[i], this.inputs[i].throttle, untilGo);
    }
    if (untilGo < STEP / 2) {
      for (let i = 0; i < this.entries.length; i++) {
        launch(this.entries[i], this.world.karts[i], this.events);
      }
      this.enter(RaceState.RACING);
      this.events.push(EventType.GO);
      return;
    }
    const before = Math.ceil(total - (this.stateT - STEP) - STEP / 2);
    if (this.countdown !== before) this.events.push(EventType.COUNTDOWN, -1, this.countdown);
  }

  /** Copies raw controls for the physics, applying race rules. @hot @param {number} i */
  gateControls(i) {
    const raw = this.inputs[i];
    const out = this.world.inputs[i];
    const e = this.entries[i];
    if (e.finished || e.dnf) {
      this.autopilot.think(this.world.karts[i], out);
      out.drift = false;
      return;
    }
    e.throttleLockT = Math.max(0, e.throttleLockT - STEP);
    out.steer = raw.steer;
    out.throttle = e.throttleLockT > 0 ? 0 : raw.throttle;
    out.brake = raw.brake;
    out.drift = raw.drift;
    if (raw.item) useNitro(this.world.karts[i], this.events);
  }

  /** @hot */
  stepRace() {
    const { entries, world, events, track } = this;
    for (let i = 0; i < this.rivals.length; i++) {
      this.rivals[i].think(world.karts[i + 1], this.inputs[i + 1]);
    }
    for (let i = 0; i < entries.length; i++) this.gateControls(i);
    world.step();
    collideKarts(world.karts, events);
    this.time += STEP;
    this.course.step(world.karts, this.time, STEP);
    chargeNitro(world.karts, track.length, STEP);
    const leader = this.order[0];
    this.show.step(world.karts, world.karts[leader].track.s, !entries[leader].finished, STEP);
    let finishers = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const k = world.karts[i];
      const racing = !e.finished && !e.dnf;
      updateRespawn(e, k, world.inputs[i], racing && this.inputs[i].reset, track, STEP, events);
      updateLaps(e, i, k.track.s, this.time, track, e.dnf ? 0 : this.laps, events);
      if (racing && e.finished) finishers++;
      if (racing) updateWrongWay(e, k, STEP, events);
    }
    updateStandings(this.order, entries, events);
    if (finishers > 0) this.announceFinish();
    this.updateOutcome();
  }

  /** Karts whose finish was registered in this step. @hot */
  announceFinish() {
    for (let i = 0; i < this.order.length; i++) {
      const id = this.order[i];
      const e = this.entries[id];
      if (!e.finished || e.announced) continue;
      e.announced = true;
      this.events.push(EventType.FINISH, id, e.place, e.totalTime);
      if (e.wrongWay) this.events.push(EventType.WRONG_WAY, id, 0);
      e.wrongWay = false;
    }
  }

  /** RACING -> FINISHED when the player is done -> RESULTS when everyone is. @hot */
  updateOutcome() {
    const t = tuning.race;
    const winner = this.entries[this.order[0]];
    const timeout = winner.finished && this.time - winner.totalTime > t.dnfAfterWinner;
    let done = true;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (timeout && !e.finished) e.dnf = true;
      if (!e.finished && !e.dnf) done = false;
    }
    const player = this.entries[PLAYER];
    if (this.state === RaceState.RACING && (player.finished || player.dnf)) {
      this.enter(RaceState.FINISHED);
    } else if (this.state === RaceState.FINISHED && done && this.stateT >= t.resultsDelay) {
      this.enter(RaceState.RESULTS);
    }
  }

  /** @hot @param {import('../snapshot.js').Snapshot} out @param {number} alpha */
  fillSnapshot(out, alpha) {
    this.world.fillSnapshot(out, alpha);
    out.t = Math.max(0, this.steps - 1 + alpha) * STEP;
    out.raceState = this.state;
    out.countdown = this.countdown;
    out.lapsTotal = this.laps;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const view = out.karts[i];
      view.place = e.place;
      view.lap = e.lap;
      view.lapProgress = e.lapProgress;
      view.bestLap = e.bestLap;
      view.lastLap = e.lastLap;
      view.totalTime = e.totalTime;
      view.finished = e.finished;
      view.dnf = e.dnf;
    }
    out.course.pickupT.set(this.course.pickupT);
    out.course.obstacleLat.set(this.course.obstacleLat);
    out.course.obstacleDir.set(this.course.obstacleDir);
    this.fillShow(out.show);
    this.fillPlayer(out.player);
  }

  /** @hot @param {import('../snapshot.js').Snapshot['show']} out */
  fillShow(out) {
    const { show } = this;
    out.kind = show.kind;
    out.t = show.t;
    out.duration = show.duration;
    out.s = show.s;
    out.lateral = show.lateral;
    out.storm = show.storm;
    out.itemS.set(show.itemS);
    out.itemLat.set(show.itemLat);
    out.itemT.set(show.itemT);
    out.itemSide.set(show.itemSide);
  }

  /** @hot @param {import('../snapshot.js').Snapshot['player']} player */
  fillPlayer(player) {
    const e = this.entries[PLAYER];
    const k = this.world.karts[PLAYER];
    const { fade } = tuning.respawn;
    player.throttle = this.inputs[PLAYER].throttle;
    player.brake = this.inputs[PLAYER].brake;
    player.wrongWay = e.wrongWay;
    player.lapTime = e.finished ? e.lastLap : this.time - e.lapStart;
    player.lapBest = e.bestLap;
    player.sector = e.sector;
    player.sectorDelta.set(e.sectorDelta);
    // 0 -> 1 while fading out, 1 -> 0 while fading in
    player.respawn01 = clamp01(e.respawning ? 2 - k.respawnT / fade : k.respawnT / fade);
  }
}

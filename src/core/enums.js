// @ts-check
// Shared enums. Values are stable: do not renumber.

export const Surface = Object.freeze({
  ASPHALT: 0,
  KERB: 1,
  GRASS: 2,
  GRAVEL: 3,
  BOOST: 4,
  OIL: 5,
  OUT: 6,
  DIRT: 7,
  MUD: 8,
  SAND: 9,
});

export const DriftTier = Object.freeze({ NONE: 0, T1: 1, T2: 2, T3: 3 });

export const RaceState = Object.freeze({
  LOADING: 0,
  INTRO: 1,
  GRID: 2,
  COUNTDOWN: 3,
  RACING: 4,
  FINISHED: 5,
  RESULTS: 6,
});

export const ItemId = Object.freeze({ NONE: 0, TURBO: 1, ROCKET: 2, OIL: 3, SHIELD: 4 });

export const AppState = Object.freeze({
  BOOT: 0,
  TITLE: 1,
  MENU: 2,
  SETUP: 3,
  LOADING: 4,
  RACE: 5,
  PAUSE: 6,
  RESULTS: 7,
});

export const BoostKind = Object.freeze({ DRIFT: 0, PAD: 1, ITEM: 2, START: 3 });

/** Show events of a race (sim/course/world-events.js). */
export const WorldEvent = Object.freeze({ NONE: 0, STORM: 1, UFO: 2, CHICKENS: 3, HARVEST: 4 });

/** Event types. Payload slots (a, b, c) per type are documented with each type. */
export const EventType = Object.freeze({
  NONE: 0,
  COUNTDOWN: 1,
  GO: 2,
  LAP: 3,
  SECTOR: 4,
  DRIFT_START: 5,
  DRIFT_TIER: 6,
  DRIFT_END: 7,
  BOOST_START: 8,
  WALL_HIT: 9,
  KART_HIT: 10,
  OFFROAD: 11,
  AIRBORNE: 12,
  LAND: 13,
  ITEM_PICK: 14,
  ITEM_USE: 15,
  ITEM_HIT: 16,
  PLACE_CHANGE: 17,
  WRONG_WAY: 18,
  FINISH: 19,
  RESPAWN: 20,
  GATE: 21,
  PICKUP: 22,
  OBSTACLE_HIT: 23,
  WORLD_EVENT: 24,
  BEAM: 25,
  CHICKEN: 26,
  GOLD: 27,
  BUMP: 28,
});

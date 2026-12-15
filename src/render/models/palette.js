// @ts-check
// Material finishes and liveries. A finish is stored per vertex, so every part shares one material.

/** Light sources baked into the model; intensity comes from the kart state. */
export const Glow = Object.freeze({ NONE: 0, STEADY: 1, BRAKE: 2, BOOST: 3, DISC: 4 });

/**
 * Slots 1-3 take the livery colour of the kart. TUB..HELMET are painted per pixel by the shader,
 * so stripe edges stay sharp on any mesh. DIGIT + n is segment n of the start number.
 */
export const Slot = Object.freeze({
  NONE: 0,
  PRIMARY: 1,
  SECONDARY: 2,
  ACCENT: 3,
  TUB: 4,
  POD: 5,
  COVER: 6,
  HELMET: 7,
  DIGIT: 10,
});

/** @typedef {{color:number, rough:number, metal:number, glow:number, slot:number}} Finish */

/** @param {number} color @param {number} rough @param {number} metal @param {number} [glow] @param {number} [slot] @returns {Finish} */
export const finish = (color, rough, metal, glow = Glow.NONE, slot = Slot.NONE) => ({
  color,
  rough,
  metal,
  glow,
  slot,
});

const paint = (/** @type {number} */ slot) => finish(0xffffff, 0.2, 0.12, Glow.NONE, slot);

export const FINISH = Object.freeze({
  primary: paint(Slot.PRIMARY),
  secondary: paint(Slot.SECONDARY),
  accent: paint(Slot.ACCENT),
  tub: paint(Slot.TUB),
  pod: paint(Slot.POD),
  cover: paint(Slot.COVER),
  helmet: paint(Slot.HELMET),
  carbon: finish(0x15171d, 0.38, 0.25),
  carbonMatt: finish(0x0e0f13, 0.75, 0.1),
  cavity: finish(0x030304, 0.95, 0),
  metal: finish(0xb9c0cc, 0.28, 0.95),
  darkMetal: finish(0x4a4e58, 0.4, 0.9),
  titanium: finish(0x8a7f76, 0.35, 0.95),
  rubber: finish(0x0f1115, 0.92, 0),
  tread: finish(0x14161b, 1, 0),
  suit: finish(0xffffff, 0.8, 0, Glow.NONE, Slot.SECONDARY),
  glove: finish(0x17181d, 0.7, 0),
  belt: finish(0xffffff, 0.7, 0, Glow.NONE, Slot.ACCENT),
  visor: finish(0x10131c, 0.06, 0.85),
  mirror: finish(0xdfe6f2, 0.04, 1),
  display: finish(0x27d3ff, 0.4, 0, Glow.STEADY),
  brakeLight: finish(0xff1c2c, 0.35, 0, Glow.BRAKE),
  exhaust: finish(0x2a2422, 0.5, 0.8, Glow.BOOST),
  disc: finish(0x5a5652, 0.45, 0.8, Glow.DISC),
});

/** [primary, secondary, accent] per kart; the first three are the selectable liveries. */
export const LIVERIES = Object.freeze([
  [0xff5a1f, 0xf3f1ea, 0x16181f],
  [0x12a8e0, 0x10131c, 0xd7ff2e],
  [0x8f3dff, 0xf3f1ea, 0xffb020],
  [0xe8223a, 0x14161d, 0xf3f1ea],
  [0x18b368, 0xf3f1ea, 0x0f2a1d],
  [0xf5c518, 0x15171d, 0xe8223a],
  [0xeef1f6, 0x1c3fa8, 0xff3d5a],
  [0x2b3040, 0xd7ff2e, 0xf3f1ea],
]);

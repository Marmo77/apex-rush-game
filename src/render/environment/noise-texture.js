// @ts-check
// Tiling lattice of random values. One filtered fetch replaces a whole procedural noise call,
// and mipmaps fade detail out with distance instead of letting it shimmer.
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
} from 'three';
import { Rng } from '../../core/rng.js';

const SIZE = 256; // lattice points before the pattern repeats
const SEED = 7;

export function createNoiseTexture() {
  const rng = new Rng(SEED);
  const data = Uint8Array.from({ length: SIZE * SIZE * 4 }, () => rng.next() * 256);
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** GLSL: smooth noise, 4 independent channels. Needs `uniform sampler2D uNoise`. */
export const NOISE_GLSL = /* glsl */ `
vec4 noise4(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${SIZE}.0);
}
`;

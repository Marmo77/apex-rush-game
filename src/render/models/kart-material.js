// @ts-check
// One PBR material for every kart part. Finish comes from vertices, livery and state from uniforms
// indexed by kart, so any number of karts shares one program and needs no per-kart materials.
import { Color, MeshStandardMaterial, Vector4 } from 'three';
import { LIVERIES, Slot } from './palette.js';

export const MAX_KARTS = 8;

const VERTEX_HEAD = /* glsl */ `
attribute vec3 aColor;
attribute vec4 aSurface;
attribute float iKart;
attribute vec2 aLoose; // type and weight; parts without the attribute read (0, 0)
uniform vec4 uMotion[${MAX_KARTS}]; // push to the back, speed, sideways, unused
uniform float uTime;
uniform vec3 uLivery[${MAX_KARTS * 3}];
uniform vec4 uState[${MAX_KARTS}];
uniform float uDigits[${MAX_KARTS}];
varying vec3 vPaint;
varying vec3 vSurface;
varying vec4 vState;
varying vec3 vModel;
flat varying int vSlot;
flat varying int vKart;
`;
/** Ears, tongues, wool and necks of the animals (models/animal-kit.js, `Loose`). */
const LOOSE_GLSL = /* glsl */ `
if (aLoose.x > 0.5) {
  vec4 motion = uMotion[kart];
  float boost = uState[kart].y;
  float w = aLoose.y;
  float t = uTime + float(kart) * 1.7;
  if (aLoose.x < 1.5) { // ears, hair, beard
    float flutter = sin(t * 26.0 + w * 2.5 + sign(position.x)) * (0.012 + 0.03 * boost) * motion.y;
    transformed += w * vec3(motion.z * 0.07, -0.05 * motion.y + flutter, 0.09 * motion.y + 0.1 * motion.x);
  } else if (aLoose.x < 2.5) { // tongue: streams past the cheek on nitro
    float wave = sin(t * 23.0 - w * 5.5);
    transformed += boost * w * vec3(0.46 - 0.12 * w, 0.1 + 0.07 * wave, 0.85 * w);
    transformed.xy += (position.xy - vec2(0.06, 0.075)) * boost * 0.9;
  } else if (aLoose.x < 3.5) { // wool
    transformed += normal * (0.006 * sin(t * 9.0 + position.y * 30.0) * motion.y + 0.03 * boost);
  } else if (aLoose.x < 4.5) { // long neck lags behind
    transformed += w * vec3(motion.z * 0.2, -0.04 * abs(motion.z), 0.13 * motion.x);
  } else { // jaw
    transformed.y -= w * (0.045 * boost * (0.75 + 0.25 * sin(t * 30.0)));
  }
}
`;
const VERTEX_PAINT = /* glsl */ `
int kart = int(iKart + 0.5);
int slot = int(aSurface.w + 0.5);
${LOOSE_GLSL}
vPaint = aColor;
if (slot >= ${Slot.DIGIT}) {
  float bit = exp2(float(slot - ${Slot.DIGIT}));
  if (mod(floor(uDigits[kart] / bit), 2.0) < 0.5) transformed = vec3(0.0);
  float light = dot(uLivery[kart * 3 + 1], vec3(0.21, 0.72, 0.07));
  vPaint = light > 0.3 ? vec3(0.008) : vec3(0.85); // always readable on its roundel
} else if (slot > 0 && slot < 4) {
  vPaint = uLivery[kart * 3 + slot - 1];
}
vModel = position;
vSlot = slot;
vKart = kart;
vSurface = aSurface.xyz;
vState = uState[kart];
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vPaint;
varying vec3 vSurface;
varying vec4 vState;
varying vec3 vModel;
flat varying int vSlot;
flat varying int vKart;
uniform vec3 uLivery[${MAX_KARTS * 3}];

// 1 where d > 0, with a one pixel wide edge.
float inside(float d) {
  float w = fwidth(d) * 0.75 + 1e-6;
  return smoothstep(-w, w, d);
}
float band(float v, float from, float to) {
  return inside(v - from) * inside(to - v);
}
vec4 paintwork() { // rgb + share of bare carbon
  vec3 p = vModel;
  vec3 main = uLivery[vKart * 3];
  vec3 second = uLivery[vKart * 3 + 1];
  vec3 accent = uLivery[vKart * 3 + 2];
  vec3 c = main;
  float bare = 0.0;
  if (vSlot == ${Slot.TUB}) {
    float rise = 0.3 + (p.z + 1.6) * 0.075;
    float wide = 0.085 * smoothstep(-1.62, -0.5, p.z);
    c = mix(c, second, band(p.y, rise, rise + wide));
    c = mix(c, accent, band(p.y, rise - 0.03 * smoothstep(-1.4, -0.3, p.z), rise - 0.008));
    float top = inside(p.y - 0.26);
    c = mix(c, second, inside(0.05 - abs(p.x)) * top);
    c = mix(c, accent, band(abs(p.x), 0.058, 0.066) * top * inside(p.y - rise - 0.1));
    c = mix(c, accent, inside(0.172 - length(p.xz - vec2(0.0, -0.75))) * top);
    c = mix(c, second, inside(0.16 - length(p.xz - vec2(0.0, -0.75))) * top);
    c = mix(c, accent, inside(-1.6 - p.z));
    bare = inside(0.185 - p.y) * inside(p.z + 1.45);
  } else if (vSlot == ${Slot.POD}) {
    float slash = p.z + p.y * 0.9;
    c = mix(c, accent, band(slash, 0.83, 0.87));
    c = mix(c, second, inside(slash - 0.9));
    float r = length(p.zy - vec2(0.06, 0.375));
    float outer = inside(abs(p.x) - 0.45);
    c = mix(c, accent, inside(0.128 - r) * outer);
    c = mix(c, second, inside(0.118 - r) * outer);
    bare = inside(0.25 - p.y);
  } else if (vSlot == ${Slot.COVER}) {
    float slash = p.z * 0.7 - p.y;
    c = mix(c, accent, band(slash, 0.2, 0.23));
    c = mix(c, second, inside(slash - 0.25));
    c = mix(c, second, inside(0.03 - abs(p.x)) * inside(p.y - 0.5));
  } else {
    float h = p.y - 0.125;
    c = mix(c, second, band(h + p.z * 0.45, 0.012, 0.05));
    c = mix(c, second, inside(0.05 - abs(p.x)) * inside(h));
    c = mix(c, accent, inside(0.022 - abs(p.x)) * inside(h));
    bare = inside(-0.085 - h);
  }
  return vec4(mix(c, vec3(0.008, 0.009, 0.012), bare), bare);
}
`;
// vState: x brake, y boost, z disc heat, w fade, negative = ghost (screen-door transparency)
const FRAGMENT_PAINT = /* glsl */ `
float bareCarbon = 0.0;
diffuseColor.rgb = vPaint;
if (vSlot >= ${Slot.TUB} && vSlot < ${Slot.DIGIT}) {
  vec4 painted = paintwork();
  diffuseColor.rgb = painted.rgb;
  bareCarbon = painted.a;
}
if (vState.w < 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.9, 1.0), 0.6); // ghost
if (vState.w != 0.0) {
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (dither < abs(vState.w)) discard;
}
`;
const FRAGMENT_GLOW = /* glsl */ `
float glow = vSurface.z;
if (glow > 3.5) totalEmissiveRadiance += vec3(2.6, 0.5, 0.06) * vState.z;
else if (glow > 2.5) totalEmissiveRadiance += vec3(3.0, 0.9, 0.25) * vState.y;
else if (glow > 1.5) totalEmissiveRadiance += vPaint * (0.35 + 3.2 * vState.x);
else if (glow > 0.5) totalEmissiveRadiance += vPaint;
`;

/** @param {{vertexShader:string, fragmentShader:string}} shader @param {string} chunk @param {string} code */
const after = (shader, chunk, code) => {
  const stage = shader.vertexShader.includes(chunk) ? 'vertexShader' : 'fragmentShader';
  if (!shader[stage].includes(chunk)) throw new Error(`Kart shader: ${chunk} not found`);
  shader[stage] = shader[stage].replace(chunk, `${chunk}\n${code}`);
};

/** Material plus the per-kart uniforms that the animator writes. */
export class KartMaterial {
  constructor() {
    this.livery = LIVERIES.flat().map((hex) => new Color(hex));
    this.states = Array.from({ length: MAX_KARTS }, () => new Vector4());
    this.digits = new Float32Array(MAX_KARTS);
    this.motion = Array.from({ length: MAX_KARTS }, () => new Vector4());
    this.time = { value: 0 };
    this.material = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
    this.material.onBeforeCompile = (/** @type {any} */ shader) => {
      shader.uniforms.uLivery = { value: this.livery };
      shader.uniforms.uState = { value: this.states };
      shader.uniforms.uDigits = { value: this.digits };
      shader.uniforms.uMotion = { value: this.motion };
      shader.uniforms.uTime = this.time;
      after(shader, '#include <begin_vertex>', VERTEX_PAINT);
      shader.vertexShader = VERTEX_HEAD + shader.vertexShader;
      after(shader, '#include <color_fragment>', FRAGMENT_PAINT);
      after(
        shader,
        '#include <roughnessmap_fragment>',
        'roughnessFactor = mix(vSurface.x, 0.42, bareCarbon);'
      );
      after(shader, '#include <metalnessmap_fragment>', 'metalnessFactor = vSurface.y;');
      after(shader, '#include <emissivemap_fragment>', FRAGMENT_GLOW);
      shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader;
    };
  }

  /** Paints kart `i` in the team colours of a driver. @param {number} i @param {number} driver @param {number} digits segment mask of the start number */
  paint(i, driver, digits) {
    LIVERIES[driver].forEach((hex, n) => this.livery[3 * i + n].setHex(hex));
    this.digits[i] = digits;
  }
}

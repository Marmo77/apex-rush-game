// @ts-check
// Road, run-off and terrain share one material. Surfaces are blended per pixel with noisy edges,
// so mud, dirt, grass and sand flow into each other without textures or visible polygons.
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import { Surface } from '../../core/enums.js';
import { createTrackSample } from '../../sim/track/query.js';
import { NOISE_GLSL, createNoiseTexture } from './noise-texture.js';
import { blurLoop } from '../../sim/track/samples.js';

/** @typedef {import('../../sim/track/spec-compiler.js').Track} Track */

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aBand;
attribute vec4 aMix;
varying vec4 vBand;
varying vec4 vMix;
varying vec3 vGround;
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec4 vBand; // metres outside the road edge, outside the inner band, lateral, s
varying vec4 vMix; // inner mud, inner sand, outer mud, outer sand
varying vec3 vGround;
uniform sampler2D uNoise;
uniform vec3 uHorizon, uZenith;
uniform float uWater;
uniform float uStartS;
float groundWet;
float groundBump;

${NOISE_GLSL}
vec3 groundColor() {
  vec2 p = vGround.xz;
  float broad = noise4(p * 0.07).r;
  float medium = noise4(p * 0.45).g;
  float near = 1.0 - smoothstep(25.0, 90.0, vViewPosition.z);
  vec4 grain = noise4(p * 4.3);
  float fine = mix(0.5, grain.r * 0.6 + noise4(p * 11.0).b * 0.4, near);
  float ragged = (medium - 0.5) * 1.5 + (fine - 0.5) * 0.7;

  vec3 grass = mix(vec3(0.115, 0.27, 0.045), vec3(0.27, 0.42, 0.075), broad * 0.7 + medium * 0.3);
  grass *= 0.78 + 0.44 * fine;
  vec3 sand = mix(vec3(0.74, 0.56, 0.33), vec3(0.86, 0.7, 0.45), medium) * (0.9 + 0.2 * fine);
  float puddle = smoothstep(0.56, 0.66, medium * 0.65 + broad * 0.35);
  vec3 mud = mix(vec3(0.15, 0.082, 0.04), vec3(0.22, 0.125, 0.062), fine);
  mud = mix(mud, vec3(0.055, 0.034, 0.022), puddle);

  // Packed dirt: two darker wheel tracks, pebbles, lighter crown.
  float lane = abs(abs(vBand.z) - 2.6);
  float rut = (1.0 - smoothstep(0.5, 1.7, lane + ragged * 0.35));
  vec3 dirt = mix(vec3(0.36, 0.215, 0.095), vec3(0.49, 0.32, 0.155), medium * 0.6 + fine * 0.4);
  dirt *= 1.0 - 0.24 * rut;
  dirt *= 1.0 - 0.3 * near * smoothstep(0.8, 0.9, grain.a);

  // Sand by altitude for the terrain, by data next to the road.
  float altitude = vGround.y - uWater;
  float beach = 1.0 - smoothstep(1.3, 2.3, altitude + ragged * 0.5);
  float innerBand = 1.0 - smoothstep(-0.35, 0.35, vBand.y + ragged);
  float mudShare = mix(vMix.z, vMix.x, innerBand);
  float sandShare = max(mix(vMix.w, vMix.y, innerBand), beach);
  float road = 1.0 - smoothstep(-0.3, 0.3, vBand.x + ragged * 0.75);

  vec3 c = mix(grass, sand, smoothstep(0.35, 0.65, sandShare + ragged * 0.2));
  float muddy = smoothstep(0.35, 0.65, mudShare + ragged * 0.2);
  c = mix(c, mud, muddy);
  c = mix(c, dirt, road);
  muddy *= 1.0 - road;

  // Start line: chequered boards of chalk.
  float line = vBand.w - uStartS;
  if (abs(line) < 1.0 && vBand.x < -0.3) {
    float check = mod(floor(line) + floor(vBand.z), 2.0);
    c = mix(c, mix(vec3(0.04), vec3(0.85), check), 0.75 + 0.25 * fine);
  }
  float damp = 1.0 - smoothstep(0.1, 0.8, altitude + ragged * 0.3);
  c *= 1.0 - 0.45 * damp;
  groundWet = max(muddy * (0.35 + 0.65 * puddle), damp * 0.6);
  groundBump = (fine * 0.05 + medium * 0.05) * (1.0 - muddy * puddle) * near;
  return c;
}
`;
const FRAGMENT_NORMAL = /* glsl */ `
vec3 dpx = dFdx(-vViewPosition);
vec3 dpy = dFdy(-vViewPosition);
vec3 r1 = cross(dpy, normal);
vec3 r2 = cross(normal, dpx);
float det = dot(dpx, r1);
vec3 slope = sign(det) * (dFdx(groundBump) * r1 + dFdy(groundBump) * r2);
normal = normalize(abs(det) * normal - slope);
`;

// Wet mud mirrors the sky and the sun; a full physical material would cost twice as much here.
const FRAGMENT_GLOSS = /* glsl */ `
if (groundWet > 0.01) {
  vec3 eye = normalize(vViewPosition);
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec3 level = normalize(mix(normal, up, 0.8));
  float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(dot(level, eye), 0.0, 1.0), 4.0);
  vec3 mirrored = reflect(-eye, level);
  float high = dot(mirrored, up);
  vec3 sky = mix(uHorizon, uZenith, smoothstep(0.05, 0.5, high)) * 0.8;
  outgoingLight = mix(outgoingLight, sky, fresnel * groundWet);
  #if NUM_DIR_LIGHTS > 0
    float glint = pow(max(dot(mirrored, directionalLights[0].direction), 0.0), 160.0);
    outgoingLight += directionalLights[0].color * glint * groundWet * 0.6;
  #endif
}
#include <opaque_fragment>
`;

/** @param {number} waterLevel @param {number} startS @param {{horizon:any, zenith:any}} sky */
export function createGroundMaterial(waterLevel, startS, sky) {
  const material = new MeshLambertMaterial();
  const noise = createNoiseTexture();
  material.onBeforeCompile = (/** @type {any} */ shader) => {
    Object.assign(shader.uniforms, {
      uWater: { value: waterLevel },
      uStartS: { value: startS },
      uNoise: { value: noise },
      uHorizon: { value: sky.horizon },
      uZenith: { value: sky.zenith },
    });
    shader.vertexShader =
      VERTEX_HEAD +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvBand = aBand;\nvMix = aMix;\nvGround = position;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <lights_lambert_pars_fragment>',
        `#include <lights_lambert_pars_fragment>\n${FRAGMENT_HEAD}` // after vViewPosition
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb = groundColor();')
      .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
      .replace('#include <opaque_fragment>', FRAGMENT_GLOSS);
  };
  return material;
}

const SKIRT = { width: 5, drop: 1.6 }; // hides the seam between ribbon and terrain

/** Cross-section from left to right: lateral offset and extra height. @param {Track} track @param {number} i */
function profile(track, i) {
  const { halfWidth: w, runoffEdge, wall } = track.samples;
  const side = (/** @type {number} */ k) => {
    const [mid, edge] = [runoffEdge[k][i], wall[k][i]];
    return [0, w * 0.55, w, (w + mid) / 2, mid, (mid + edge) / 2, edge, edge + SKIRT.width];
  };
  const [left, right] = [side(0), side(1)];
  return [...left.reverse(), ...right.slice(1).map((v) => -v)];
}

const BLEND = 5; // samples over which one run-off turns into the next

/** Share of a surface per sample, smoothed along the lap. @param {Uint8Array} codes @param {number} surface */
function share(codes, surface) {
  const data = Float64Array.from(codes, (c) => (c === surface ? 1 : 0));
  blurLoop(data, BLEND);
  return data;
}

/** Road and run-off up to the boundary. @param {Track} track @param {any} material */
export function createRoad(track, material) {
  const d = track.samples;
  const p = createTrackSample();
  const columns = profile(track, 0).length;
  const rows = d.count + 1;
  const position = new Float32Array(rows * columns * 3);
  const band = new Float32Array(rows * columns * 4);
  const mix = new Float32Array(rows * columns * 4);
  const { MUD, SAND } = Surface;
  const shares = [0, 1].map((k) => [
    share(d.runoff[k], MUD),
    share(d.runoff[k], SAND),
    share(d.outer[k], MUD),
    share(d.outer[k], SAND),
  ]);
  let v = 0;
  for (let row = 0; row < rows; row++) {
    const i = row % d.count;
    profile(track, i).forEach((lateral, c) => {
      const k = lateral >= 0 ? 0 : 1;
      const skirt = c === 0 || c === columns - 1;
      track.sampleAt(i * d.step, p, skirt ? Math.sign(lateral) * d.wall[k][i] : lateral);
      const out = skirt ? Math.sign(lateral) * SKIRT.width : 0;
      const flat = 1 / Math.hypot(p.tx, p.tz);
      position[3 * v] = p.x + p.tz * flat * out;
      position[3 * v + 1] = p.y - (skirt ? SKIRT.drop : 0);
      position[3 * v + 2] = p.z - p.tx * flat * out;
      const a = Math.abs(lateral);
      band.set([a - d.halfWidth, a - d.runoffEdge[k][i], lateral, row * d.step], 4 * v);
      for (let m = 0; m < 4; m++) mix[4 * v + m] = shares[k][m][i];
      v++;
    });
  }
  /** @type {number[]} */
  const index = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = row * columns + c;
      index.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aBand', new BufferAttribute(band, 4));
  geometry.setAttribute('aMix', new BufferAttribute(mix, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

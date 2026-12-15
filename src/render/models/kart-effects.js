// @ts-check
// Contact shadow under each kart and exhaust flames. Both are instanced like the kart itself.
import {
  AdditiveBlending,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { clamp01, smoothstep } from '../../core/math.js';
import { EXHAUSTS } from './kart-details.js';
import { MAX_KARTS } from './kart-material.js';
import { WHEELS } from './kart-factory.js';

const SHADOW = { width: 2.9, length: 4.5, px: 64, py: 96 };

/** Soft occlusion of a rounded box. @param {number} x @param {number} z @param {number[]} c centre @param {number[]} h half size @param {number} blur */
function boxShade(x, z, c, h, blur) {
  const dx = Math.max(0, Math.abs(x - c[0]) - h[0]);
  const dz = Math.max(0, Math.abs(z - c[1]) - h[1]);
  return 1 - smoothstep(0, blur, Math.hypot(dx, dz));
}

function contactTexture() {
  const { width, length, px, py } = SHADOW;
  const data = new Uint8Array(px * py * 4);
  for (let j = 0; j < py; j++) {
    for (let i = 0; i < px; i++) {
      const x = ((i + 0.5) / px - 0.5) * width;
      const z = (0.5 - (j + 0.5) / py) * length;
      let light = 1 - 0.75 * boxShade(x, z, [0, 0.2], [0.62, 1.1], 0.4);
      light *= 1 - 0.45 * boxShade(x, z, [0, -1.55], [0.85, 0.1], 0.3);
      for (const [wx, , wz] of WHEELS)
        light *= 1 - 0.85 * boxShade(x, z, [wx, wz], [0.1, 0.06], 0.3);
      data[4 * (j * px + i) + 3] = Math.round(255 * clamp01(1 - light));
    }
  }
  const texture = new DataTexture(data, px, py);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createContactShadow() {
  const geometry = new PlaneGeometry(SHADOW.width, SHADOW.length).rotateX(-Math.PI / 2);
  const material = new MeshBasicMaterial({
    map: contactTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return { geometry, material };
}

/** Cones along +Z from both exhausts; `aFlame` = along (0..1), radius factor, seed. */
function flameGeometry() {
  /** @type {number[]} */ const position = [];
  /** @type {number[]} */ const flame = [];
  /** @type {number[]} */ const index = [];
  const sides = 12;
  EXHAUSTS.forEach(([x, y, z], e) => {
    for (let ring = 0; ring <= 5; ring++) {
      const u = ring / 5;
      const radius = 0.05 * (1 - u) ** 0.7 * (1 + 1.4 * u);
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const base = position.length / 3;
        position.push(x + Math.cos(a) * radius, y + Math.sin(a) * radius, z);
        flame.push(u, e);
        if (ring === 5) continue;
        const next = base - k + ((k + 1) % sides);
        index.push(base, next, base + sides, next, next + sides, base + sides);
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aFlame', new Float32BufferAttribute(flame, 2));
  geometry.setIndex(index);
  return geometry;
}

/** @param {{value:any}} states shared per-kart state uniform @param {{value:number}} time */
export function createFlames(states, time) {
  const material = new ShaderMaterial({
    uniforms: { uState: states, uTime: time },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec2 aFlame;
      attribute float iKart;
      uniform vec4 uState[${MAX_KARTS}];
      uniform float uTime;
      varying float vAlong;
      varying float vPower;
      void main() {
        float power = uState[int(iKart + 0.5)].y;
        float t = uTime * 31.0 + aFlame.y * 2.7 + iKart * 1.9;
        float flicker = 0.82 + 0.12 * sin(t) + 0.08 * sin(t * 2.3);
        vec3 p = position;
        p.z += aFlame.x * power * flicker * 1.15;
        p.y += aFlame.x * aFlame.x * 0.05;
        vAlong = aFlame.x;
        vPower = power;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlong;
      varying float vPower;
      void main() {
        vec3 color = mix(vec3(0.75, 0.9, 1.0), vec3(1.0, 0.42, 0.08), smoothstep(0.0, 0.55, vAlong));
        gl_FragColor = vec4(color * (1.0 - vAlong) * vPower, 1.0);
      }`,
  });
  return { geometry: flameGeometry(), material };
}

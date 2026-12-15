// @ts-check
// Storm look: dark sky, rain streaks, lightning, and a rainbow once it is over.
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
} from 'three';
import { clamp01, damp, lerp } from '../../core/math.js';
import { Rng } from '../../core/rng.js';
import { SKY } from './sky.js';

const DROPS = 900;
const BOX = [34, 16, 34]; // m of rain around the camera
const RAINBOW_S = 26;
const STORM = {
  horizon: new Color(0x93a0a6),
  middle: new Color(0x5d6e7c),
  zenith: new Color(0x2c3a48),
  ground: new Color(0x8a9490),
  haze: new Color(0x87949a),
};
const NAMES = /** @type {(keyof typeof STORM)[]} */ (Object.keys(STORM));
const SUNNY = Object.fromEntries(NAMES.map((name) => [name, SKY[name].clone()]));

function createRain() {
  const quad = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  const rng = new Rng(5);
  const seeds = Float32Array.from({ length: DROPS * 3 }, () => rng.next());
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime, uPower;
      varying float vFade;
      void main() {
        vec3 box = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
        vec3 fall = vec3(2.5, -24.0, 1.5);
        vec3 p = aSeed * box + fall * uTime;
        p = cameraPosition + mod(p - cameraPosition, box) - box * 0.5;
        vec3 side = normalize(cross(fall, cameraPosition - p));
        p += side * position.x * 0.018 + normalize(fall) * position.y * 0.85;
        vFade = uPower * (1.0 - abs(position.y) * 1.6) * step(aSeed.x, uPower);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() { gl_FragColor = vec4(0.78, 0.87, 0.95, 0.42 * vFade); }`,
  });
  const mesh = new Mesh(geometry, material);
  geometry.instanceCount = DROPS;
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  return mesh;
}

function createRainbow() {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      varying vec3 vLocal;
      void main() {
        float u = (length(vLocal.xy) - 0.86) / 0.14;
        vec3 c = clamp(abs(mod(0.78 - u * 0.78 + vec3(0.0, 4.0, 2.0) / 6.0, 1.0) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        float edge = smoothstep(0.0, 0.2, u) * smoothstep(1.0, 0.8, u);
        gl_FragColor = vec4(c * edge * uPower * smoothstep(0.0, 0.25, vLocal.y) * 0.4, 1.0);
      }`,
  });
  const mesh = new Mesh(new RingGeometry(0.86, 1, 72, 1, 0, Math.PI), material);
  mesh.scale.setScalar(430);
  mesh.frustumCulled = false;
  return mesh;
}

export class Weather {
  /** @param {any} scene @param {any} sun light @param {any} fill light @param {any} sunDir @param {{x:number, z:number}} centre */
  constructor(scene, sun, fill, sunDir, centre) {
    this.scene = scene;
    this.sun = sun;
    this.fill = fill;
    this.base = {
      sun: sun.intensity,
      fill: fill.intensity,
      reflections: scene.environmentIntensity,
    };
    this.rain = createRain();
    this.rainbow = createRainbow();
    // Opposite the sun, as in nature.
    this.rainbow.position.set(centre.x - sunDir.x * 700, -40, centre.z - sunDir.z * 700);
    this.rainbow.rotation.y = Math.atan2(sunDir.x, sunDir.z);
    this.rainbow.renderOrder = 5;
    scene.add(this.rain, this.rainbow);
    this.power = 0;
    this.flash = 0;
    this.nextFlash = 3;
    this.afterglow = 0;
    this.rng = new Rng(17);
    this.calm = false;
  }

  /** Brightness for unlit effects. */
  get light() {
    return 1 - 0.45 * this.power + this.flash * 0.6;
  }

  /** @hot @param {number} storm 0..1 @param {number} dt */
  update(storm, dt) {
    this.power = damp(this.power, storm, 2.5, dt);
    if (storm > 0.5) this.afterglow = RAINBOW_S;
    else this.afterglow = Math.max(0, this.afterglow - dt);
    this.rainbow.material.uniforms.uPower.value =
      (1 - this.power) * clamp01(this.afterglow / 6) * clamp01((RAINBOW_S - this.afterglow) / 4);
    this.rainbow.visible = this.afterglow > 0 && this.power < 0.9;
    this.rain.visible = this.power > 0.02;
    this.rain.material.uniforms.uPower.value = this.power;
    this.rain.material.uniforms.uTime.value += dt;
    this.strike(dt);
    const active = this.power > 0.002 || this.flash > 0.01;
    if (!active && this.calm) return;
    this.calm = !active;
    this.apply();
  }

  /** Lightning: a double flash every few seconds. @hot @param {number} dt */
  strike(dt) {
    this.flash *= Math.exp(-dt * 7);
    if (this.power < 0.7) return;
    this.nextFlash -= dt;
    if (this.nextFlash > 0) return;
    const second = this.nextFlash < -0.12;
    if (!second && this.flash > 0.3) return;
    this.flash = second ? 0.7 : 1;
    if (second || this.rng.next() < 0.4) this.nextFlash = this.rng.range(2.5, 7);
  }

  /** @hot */
  apply() {
    const { scene, base, power, flash } = this;
    for (let i = 0; i < NAMES.length; i++) {
      const name = NAMES[i];
      SKY[name].copy(SUNNY[name]).lerp(STORM[name], power);
      SKY[name].addScalar(flash * 0.35);
    }
    scene.fog.color.copy(SKY.haze);
    scene.fog.near = lerp(220, 40, power);
    scene.fog.far = lerp(1500, 620, power);
    scene.environmentIntensity = base.reflections * (1 - 0.5 * power);
    this.sun.intensity = base.sun * (1 - 0.82 * power) + flash * 1.5;
    this.fill.intensity = base.fill * (1 - 0.12 * power) + flash * 1.6;
  }
}

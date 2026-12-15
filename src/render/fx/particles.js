// @ts-check
// One GPU particle system for everything that flies: dust, mud, feathers, bubbles, confetti.
// A particle is written once; the vertex shader computes its whole life from its age.
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { Rng } from '../../core/rng.js';

const CAPACITY = 1600;

export const Shape = Object.freeze({
  SMOKE: 0,
  CLOD: 1,
  FEATHER: 2,
  STAR: 3,
  BUBBLE: 4,
  PAPER: 5,
  DROP: 6,
  STREAK: 7,
  RING: 8,
  HEART: 9,
});

const VERTEX = /* glsl */ `
attribute vec4 aStart; // position, birth
attribute vec4 aVelocity; // velocity, life
attribute vec4 aLook; // size at birth, size at death, spin, shape
attribute vec4 aTint; // colour, gravity
uniform float uTime;
varying vec2 vUv;
varying vec3 vTint;
varying float vAge;
flat varying int vShape;
void main() {
  float age = uTime - aStart.w;
  float life = aVelocity.w;
  vAge = age / life;
  vUv = position.xy * 2.0;
  vTint = aTint.rgb;
  vShape = int(aLook.w + 0.5);
  if (age < 0.0 || age > life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  bool light = vShape == 0 || vShape == 2 || vShape == 4 || vShape == 5;
  float drag = light ? 2.6 : 0.7;
  vec3 p = aStart.xyz + aVelocity.xyz * (1.0 - exp(-drag * age)) / drag;
  p.y -= aTint.w * (light ? age : 0.5 * age * age);
  if (vShape == 2 || vShape == 5) p.x += 0.25 * sin(age * 5.0 + aStart.w * 40.0);
  float size = mix(aLook.x, aLook.y, vAge);
  vec4 view = viewMatrix * vec4(p, 1.0);
  vec2 corner = position.xy * size;
  if (vShape == 7) {
    vec3 along = (viewMatrix * vec4(aVelocity.xyz, 0.0)).xyz;
    vec2 d = normalize(along.xy + vec2(1e-4));
    corner = d * position.y * size * 9.0 + vec2(-d.y, d.x) * position.x * size * 0.7;
  } else if (vShape == 8) {
    view = viewMatrix * vec4(p.x + corner.x, p.y, p.z + corner.y, 1.0);
    corner = vec2(0.0);
  } else {
    float a = aLook.z * age + aStart.w * 50.0;
    float flip = vShape == 5 || vShape == 2 ? cos(age * 7.0 + aStart.w * 90.0) : 1.0;
    corner.x *= flip;
    corner = mat2(cos(a), sin(a), -sin(a), cos(a)) * corner;
  }
  view.xy += corner;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = /* glsl */ `
uniform float uLight;
varying vec2 vUv;
varying vec3 vTint;
varying float vAge;
flat varying int vShape;
void main() {
  float r = length(vUv);
  float alpha = 0.0;
  vec3 c = vTint;
  float lit = uLight;
  if (vShape == 0) alpha = 0.42 * smoothstep(1.0, 0.1, r) * smoothstep(1.0, 0.35, vAge);
  else if (vShape == 1) {
    float lump = 0.78 + 0.14 * sin(atan(vUv.y, vUv.x) * 5.0 + vTint.r * 60.0);
    alpha = step(r, lump);
    c *= 0.75 + 0.45 * vUv.y;
  } else if (vShape == 2) {
    float bend = vUv.x - 0.22 * (vUv.y * vUv.y - 0.4);
    float w = 0.36 * (1.0 - vUv.y * vUv.y) * (1.0 + 0.4 * vUv.y);
    alpha = step(abs(bend), w) * step(abs(vUv.y), 0.95);
    c *= 1.0 - 0.25 * smoothstep(0.05, 0.0, abs(bend));
  } else if (vShape == 3) {
    float a = atan(vUv.y, vUv.x);
    float edge = 0.62 + 0.32 * cos(a * 5.0);
    alpha = smoothstep(edge, edge - 0.15, r);
    c = mix(vec3(1.0), c, smoothstep(0.0, 0.5, r));
    lit = 1.35;
  } else if (vShape == 4) {
    float rim = smoothstep(0.62, 0.92, r) * step(r, 0.95);
    float shine = smoothstep(0.24, 0.1, length(vUv - vec2(-0.36, 0.42)));
    alpha = max(rim * 0.75, shine);
    c = mix(c, vec3(1.0), shine);
  } else if (vShape == 5) {
    alpha = step(max(abs(vUv.x) * 1.6, abs(vUv.y)), 0.9);
  } else if (vShape == 6) {
    float w = 0.62 * sqrt(max(0.0, 1.0 - vUv.y * vUv.y)) * (0.75 - 0.35 * vUv.y);
    alpha = step(abs(vUv.x), w);
    c *= 0.85 + 0.25 * vUv.y;
  } else if (vShape == 7) {
    alpha = smoothstep(1.0, 0.2, abs(vUv.x)) * smoothstep(1.0, 0.3, abs(vUv.y));
    lit = 1.4;
  } else if (vShape == 8) {
    alpha = smoothstep(0.7, 0.86, r) * smoothstep(1.0, 0.9, r) * 0.9;
    lit = 1.3;
  } else {
    vec2 h = vec2(abs(vUv.x), vUv.y + 0.1);
    alpha = step(length(h - vec2(0.36, 0.25)), 0.4);
    alpha = max(alpha, step(h.x * 0.95 - h.y, 0.75) * step(h.y, 0.25) * step(h.x, 0.76));
  }
  alpha *= smoothstep(1.0, 0.82, vAge);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(c * lit, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Particles {
  constructor() {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    this.attributes = ['aStart', 'aVelocity', 'aLook', 'aTint'].map((name) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
      attribute.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      return attribute;
    });
    geometry.instanceCount = CAPACITY;
    const [start, velocity, look, tint] = this.attributes.map(
      (a) => /** @type {Float32Array} */ (a.array)
    );
    this.start = start;
    this.velocity = velocity;
    this.look = look;
    this.tint = tint;
    this.start.fill(-1000);
    this.uniforms = { uTime: { value: 0 }, uLight: { value: 1 } };
    const material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.cursor = 0;
    this.dirty = false;
    this.rng = new Rng(99);
    /** Direction shared by `burst` and emitters, so that calls stay short. */
    this.gravity = 9;
    this.spin = 0;
  }

  /** @hot @param {number} spread */
  jitter(spread) {
    return (this.rng.next() - 0.5) * 2 * spread;
  }

  /**
   * @hot @param {number} shape @param {number[]} color linear rgb
   * @param {number} x @param {number} y @param {number} z
   * @param {number} vx @param {number} vy @param {number} vz
   * @param {number} life s @param {number} size0 m @param {number} size1 m
   */
  emit(shape, color, x, y, z, vx, vy, vz, life, size0, size1) {
    const i = this.cursor * 4;
    this.cursor = (this.cursor + 1) % CAPACITY;
    this.dirty = true;
    this.start[i] = x;
    this.start[i + 1] = y;
    this.start[i + 2] = z;
    this.start[i + 3] = this.uniforms.uTime.value;
    this.velocity[i] = vx;
    this.velocity[i + 1] = vy;
    this.velocity[i + 2] = vz;
    this.velocity[i + 3] = life * (0.75 + 0.5 * this.rng.next());
    this.look[i] = size0;
    this.look[i + 1] = size1;
    this.look[i + 2] = this.jitter(this.spin);
    this.look[i + 3] = shape;
    const shade = 0.82 + 0.36 * this.rng.next();
    this.tint[i] = color[0] * shade;
    this.tint[i + 1] = color[1] * shade;
    this.tint[i + 2] = color[2] * shade;
    this.tint[i + 3] = this.gravity;
  }

  /** Same shape in all directions. @hot @param {number} count @param {number} shape @param {number[]} color @param {number} x @param {number} y @param {number} z @param {number} speed @param {number} life @param {number} size */
  burst(count, shape, color, x, y, z, speed, life, size) {
    for (let i = 0; i < count; i++) {
      const up = speed * (0.35 + 0.65 * this.rng.next());
      const s = size * (0.7 + 0.6 * this.rng.next());
      this.emit(
        shape,
        color,
        x + this.jitter(0.3),
        y + this.jitter(0.2),
        z + this.jitter(0.3),
        this.jitter(speed),
        up,
        this.jitter(speed),
        life,
        s,
        s
      );
    }
  }

  /** @hot @param {number} dt @param {number} light */
  update(dt, light) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uLight.value = light;
    if (!this.dirty) return;
    this.dirty = false;
    for (let i = 0; i < 4; i++) this.attributes[i].needsUpdate = true;
  }
}

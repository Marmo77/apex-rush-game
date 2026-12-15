// @ts-check
// Draws the show events of the snapshot: UFO with its beam, running chickens, golden pumpkins.
// Arrival and departure are animated here; everything that matters for the race comes from the sim.
import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  ShaderMaterial,
} from 'three';
import { WorldEvent } from '../../core/enums.js';
import { clamp01, damp, smoothstep } from '../../core/math.js';
import { createTrackSample } from '../../sim/track/query.js';
import { buildPumpkin } from '../models/props-farm.js';
import { buildChicken, buildFloatingCow, buildUfo, gild } from '../models/props-show.js';

/** @typedef {import('../../sim/snapshot.js').Snapshot} Snapshot */

const UFO_HEIGHT = 10.5;
const BEAM = { top: 1.5, bottom: 3.4 };
const CHICKEN_FLIGHT = 1.5; // s in the air after a hit
const FLY_SPEED = 7;
const FLY_GRAVITY = 9.5;

/** @param {{value:number}} time */
function createBeam(time) {
  const geometry = new CylinderGeometry(BEAM.top, BEAM.bottom, 1, 40, 1, true);
  geometry.translate(0, -0.5, 0);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: time, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower;
      varying vec2 vUv;
      varying vec3 vNormalView;
      void main() {
        float rings = 0.6 + 0.4 * sin(vUv.y * 46.0 - uTime * 9.0);
        float soft = pow(abs(vNormalView.z), 1.5);
        vec3 c = mix(vec3(0.3, 1.0, 0.6), vec3(0.75, 1.0, 0.5), vUv.y);
        gl_FragColor = vec4(c * rings * soft * uPower * (0.22 + 0.3 * vUv.y), 1.0);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 9;
  return mesh;
}

export class ShowView {
  /** @param {import('../../sim/track/spec-compiler.js').Track} track @param {any} material @param {{value:number}} time */
  constructor(track, material, time) {
    this.track = track;
    this.time = time;
    this.group = new Group();
    this.node = new Object3D();
    this.sample = createTrackSample();
    this.ufo = new Mesh(buildUfo(), material);
    this.cow = new Mesh(buildFloatingCow(), material);
    this.beam = createBeam(time);
    this.ufo.castShadow = true;
    this.chickens = this.instanced(buildChicken(), material);
    this.gold = this.instanced(gild(buildPumpkin), material);
    this.group.add(this.ufo, this.cow, this.beam);
    /** Height of the UFO above its working position, and whether it has work. */
    this.lift = 90;
    this.spin = 0;
  }

  /** @param {any} geometry @param {any} material */
  instanced(geometry, material) {
    const mesh = new InstancedMesh(geometry, material, 16);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** @hot @param {Snapshot} snapshot @param {number} dt */
  update(snapshot, dt) {
    const { show } = snapshot;
    this.updateUfo(show, dt);
    this.chickens.visible = show.kind === WorldEvent.CHICKENS;
    if (this.chickens.visible) this.updateChickens(show);
    this.gold.visible = show.kind === WorldEvent.HARVEST;
    if (this.gold.visible) this.updateGold(show);
  }

  /** @hot @param {Snapshot['show']} show @param {number} dt */
  updateUfo(show, dt) {
    const here = show.kind === WorldEvent.UFO && show.duration - show.t > 1.2;
    this.lift = damp(this.lift, here ? 0 : 130, here ? 1.6 : 1.1, dt);
    const visible = this.lift < 110;
    this.ufo.visible = visible;
    const power = here ? clamp01(show.t + 0.5) * smoothstep(8, 0, this.lift) : 0;
    this.beam.visible = this.cow.visible = visible && power > 0.01;
    if (!visible) return;
    const t = this.time.value;
    if (show.kind === WorldEvent.UFO) this.track.sampleAt(show.s, this.sample, show.lateral);
    const p = this.sample;
    this.spin += dt * 1.7;
    const y = p.y + UFO_HEIGHT + this.lift + Math.sin(t * 2.1) * 0.35;
    this.ufo.position.set(p.x, y, p.z);
    this.ufo.rotation.set(Math.sin(t * 1.3) * 0.09, this.spin, Math.cos(t * 1.7) * 0.09);
    this.beam.position.set(p.x, y - 0.6, p.z);
    this.beam.scale.set(1, y - 0.6 - p.y, 1);
    this.beam.material.uniforms.uPower.value = power;
    const rise = 0.5 + 0.5 * Math.sin(t * 0.8);
    this.cow.position.set(p.x, p.y + 3.4 + rise * 3, p.z);
    this.cow.rotation.set(Math.sin(t * 0.9) * 0.6, t * 1.1, Math.sin(t * 0.7) * 0.5);
    this.cow.scale.setScalar(1.1 * power);
  }

  /** @hot @param {Snapshot['show']} show */
  updateChickens(show) {
    const { node } = this;
    for (let i = 0; i < show.itemS.length; i++) {
      const p = this.track.sampleAt(show.itemS[i], this.sample, show.itemLat[i]);
      const hit = show.itemT[i];
      const step = this.time.value * 17 + i * 1.7;
      const facing = Math.atan2(-p.tx, -p.tz) + show.itemSide[i] * -1.5708;
      node.position.set(p.x, p.y + Math.abs(Math.sin(step)) * 0.16, p.z);
      node.rotation.set(0, facing + Math.sin(step * 0.31) * 0.4, Math.sin(step) * 0.16);
      node.scale.setScalar(hit > CHICKEN_FLIGHT ? 0.0001 : 1.45);
      if (hit > 0 && hit <= CHICKEN_FLIGHT) {
        node.position.y += FLY_SPEED * hit - FLY_GRAVITY * 0.5 * hit * hit;
        node.position.x += Math.sin(i * 2.4) * hit * 4;
        node.position.z += Math.cos(i * 2.4) * hit * 4;
        node.rotation.x = hit * 13;
      }
      node.updateMatrix();
      this.chickens.setMatrixAt(i, node.matrix);
    }
    this.chickens.instanceMatrix.needsUpdate = true;
  }

  /** Pumpkins drop from the sky one after another, then hover. @hot @param {Snapshot['show']} show */
  updateGold(show) {
    const { node } = this;
    const leaving = smoothstep(0, 0.6, show.duration - show.t);
    for (let i = 0; i < show.itemS.length; i++) {
      const p = this.track.sampleAt(show.itemS[i], this.sample, show.itemLat[i]);
      const fall = Math.max(0, -show.t - 0.4 + i * 0.1);
      const bounce = Math.abs(Math.sin(this.time.value * 3.2 + i * 0.7)) * 0.35;
      node.position.set(p.x, p.y + 0.3 + bounce + fall * fall * 14, p.z);
      node.rotation.set(0, this.time.value * 2.4 + i, 0);
      node.scale.setScalar(
        Math.max(0.0001, 1.2 * leaving * (1 - smoothstep(0, 0.4, show.itemT[i])))
      );
      node.updateMatrix();
      this.gold.setMatrixAt(i, node.matrix);
    }
    this.gold.instanceMatrix.needsUpdate = true;
  }
}

// @ts-check
// Moving things of the course: cows (on the road and watching), bales, pickups, gates, windmill.
import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, Object3D, Vector3 } from 'three';
import { EventType } from '../../core/enums.js';
import { clamp, damp, smoothstep, wrapAngle } from '../../core/math.js';
import { createTrackSample } from '../../sim/track/query.js';
import {
  COW_HEAD,
  COW_HIPS,
  buildCowBody,
  buildCowHead,
  buildCowLeg,
} from '../models/props-cow.js';
import {
  WINDMILL_HUB,
  buildBale,
  buildBlades,
  buildChurn,
  buildGate,
  buildPumpkin,
  buildStartArch,
} from '../models/props-farm.js';

/** @typedef {import('../../sim/snapshot.js').Snapshot} Snapshot */

const SPECTATORS = [
  ['pasture', 0.2, 5], ['pasture', 0.28, 9], ['pasture', 0.36, 5.5], ['pasture', 0.5, 7], ['pasture', 0.55, -5],
  ['pasture', 0.7, -8], ['pasture', 0.78, -5], ['pasture', 0.86, 6], ['hill_drop', 0.2, -5], ['hill_drop', 0.3, -8],
  ['mill_climb', 0.9, -6], ['beach_run', 0.5, -5],
]; // prettier-ignore
const HEAD_LIMIT = 1.25; // rad
const STRIDE = 3.4; // rad of leg swing per metre walked
const LEG_SWING = 0.5;
const JOLT_TIME = 0.7; // s, hop of a cow or bale that was hit
const JOLT_HEIGHT = 1.1;
const VIEW = { far: 190, behind: 20 }; // m, further objects are not drawn

export class CourseView {
  /**
   * @param {import('../../sim/track/spec-compiler.js').Track} track
   * @param {import('./scatter.js').Scatter} scatter @param {any} material
   */
  constructor(track, scatter, material) {
    this.group = new Group();
    this.track = track;
    this.material = material;
    this.markers = track.markers;
    this.sample = createTrackSample();
    this.node = new Object3D();
    this.node.rotation.order = 'YXZ';
    this.base = new Matrix4();
    this.point = new Vector3();
    this.time = 0;
    /** Camera matrix of this frame. @type {number[]} */
    this.eye = new Matrix4().elements;

    const { obstacles, pickups, gates } = this.markers;
    this.jolt = new Float32Array(obstacles.length);
    this.roadCows = obstacles.map((o, i) => (o.kind === 'cow' ? i : -1)).filter((i) => i >= 0);
    this.bales = obstacles.map((o, i) => (o.kind === 'bale' ? i : -1)).filter((i) => i >= 0);
    this.spectators = SPECTATORS.map(([id, t, beyond]) => {
      const p = scatter.beside(String(id), Number(t), Number(beyond));
      return { x: p.x, y: p.y, z: p.z, yaw: p.yaw + Math.PI + Number(t) * 5 - 2 };
    });
    const cows = this.roadCows.length + this.spectators.length;
    this.headYaw = new Float32Array(cows);
    this.cowBody = this.instanced(buildCowBody(), cows);
    this.cowLeg = this.instanced(buildCowLeg(), cows * 4);
    this.cowHead = this.instanced(buildCowHead(), cows);
    this.bale = this.instanced(buildBale(), this.bales.length);
    this.pumpkins = pickups.map((p, i) => (p.kind === 'pumpkin' ? i : -1)).filter((i) => i >= 0);
    this.churns = pickups.map((p, i) => (p.kind === 'churn' ? i : -1)).filter((i) => i >= 0);
    this.pumpkin = this.instanced(buildPumpkin(), this.pumpkins.length);
    this.churn = this.instanced(buildChurn(), this.churns.length);
    this.placeGates(gates);
    this.blades = this.placeBlades(scatter.windmill);
  }

  /** @param {any} geometry @param {number} count */
  instanced(geometry, count) {
    const mesh = new InstancedMesh(geometry, this.material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** Puts `node` on the road, facing the driving direction. @hot @param {number} s @param {number} lateral */
  onRoad(s, lateral) {
    const p = this.track.sampleAt(s, this.sample, lateral);
    this.node.position.set(p.x, p.y, p.z);
    this.node.rotation.set(0, Math.atan2(-p.tx, -p.tz), 0);
    this.node.scale.setScalar(1);
  }

  /** @param {{s:number, lateral:number}[]} gates */
  placeGates(gates) {
    const mesh = this.instanced(buildGate(), gates.length);
    gates.forEach((g, i) => {
      this.onRoad(g.s, g.lateral);
      this.node.updateMatrix();
      mesh.setMatrixAt(i, this.node.matrix);
    });
    const arch = new Mesh(buildStartArch(this.track.samples.halfWidth), this.material);
    this.onRoad(this.track.startLineS, 0);
    arch.position.copy(this.node.position);
    arch.rotation.copy(this.node.rotation);
    arch.castShadow = arch.receiveShadow = true;
    this.group.add(arch);
  }

  /** @param {{x:number, y:number, z:number, yaw:number} | undefined} mill */
  placeBlades(mill) {
    const blades = new Mesh(buildBlades(), this.material);
    if (mill) {
      const [, up, out] = WINDMILL_HUB;
      blades.position.set(
        mill.x + Math.sin(mill.yaw) * out,
        mill.y + up,
        mill.z + Math.cos(mill.yaw) * out
      );
      blades.rotation.set(0, mill.yaw, 0);
    }
    blades.castShadow = true;
    this.group.add(blades);
    return blades;
  }

  /** @hot @param {Snapshot} snapshot @param {number} dt @param {any} camera */
  update(snapshot, dt, camera) {
    this.time += dt;
    this.eye = camera.matrixWorld.elements;
    this.blades.rotateZ(dt * 0.6);
    const { events, course } = snapshot;
    for (let i = 0; i < events.count; i++) {
      const e = events.at(i);
      if (e.type === EventType.OBSTACLE_HIT) this.jolt[e.b] = 1;
    }
    for (let i = 0; i < this.jolt.length; i++) {
      this.jolt[i] = Math.max(0, this.jolt[i] - dt / JOLT_TIME);
    }
    this.updateBales();
    this.updatePickups(this.pumpkins, this.pumpkin, course.pickupT, 1.15);
    this.updatePickups(this.churns, this.churn, course.pickupT, 1.2);
    this.updateCows(snapshot, dt);
  }

  /** Whether `node` is near enough and not behind the camera. @hot */
  visible() {
    const e = this.eye;
    const { x, z } = this.node.position;
    const dx = x - e[12];
    const dz = z - e[14];
    return dx * dx + dz * dz < VIEW.far * VIEW.far && dx * e[8] + dz * e[10] < VIEW.behind;
  }

  /** @hot */
  updateBales() {
    let slot = 0;
    for (let n = 0; n < this.bales.length; n++) {
      const i = this.bales[n];
      const o = this.markers.obstacles[i];
      const { node } = this;
      this.onRoad(o.s, o.lateral);
      if (!this.visible()) continue;
      const hop = this.jolt[i];
      node.position.y += Math.sin(Math.PI * hop) * JOLT_HEIGHT;
      node.rotation.y += 0.4 + n;
      node.rotation.x = hop * Math.PI * 2;
      node.updateMatrix();
      this.bale.setMatrixAt(slot++, node.matrix);
    }
    this.bale.count = slot;
    this.bale.instanceMatrix.needsUpdate = true;
  }

  /** Bobbing and turning; pops on pickup and grows back. @hot @param {number[]} list @param {any} mesh @param {Float32Array} wait @param {number} size */
  updatePickups(list, mesh, wait, size) {
    let slot = 0;
    for (let n = 0; n < list.length; n++) {
      const i = list[n];
      const p = this.markers.pickups[i];
      const { node } = this;
      this.onRoad(p.s, p.lateral);
      if (!this.visible()) continue;
      node.position.y += 0.3 + 0.14 * Math.sin(this.time * 2.6 + i);
      node.rotation.y += this.time * 1.5 + i;
      node.scale.setScalar(size * (1 - smoothstep(0, 0.35, wait[i])) + 0.0001);
      node.updateMatrix();
      mesh.setMatrixAt(slot++, node.matrix);
    }
    mesh.count = slot;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** @hot @param {Snapshot} snapshot @param {number} dt */
  updateCows(snapshot, dt) {
    const { course, karts } = snapshot;
    let leader = karts[0];
    for (let i = 1; i < karts.length; i++) if (karts[i].place < leader.place) leader = karts[i];
    const road = this.roadCows.length;
    let slot = 0;
    for (let n = 0; n < this.headYaw.length; n++) {
      const { node } = this;
      let walked = 0;
      let walking = 0;
      if (n < road) {
        const i = this.roadCows[n];
        const o = this.markers.obstacles[i];
        this.onRoad(o.s, course.obstacleLat[i]);
        walked = course.obstacleLat[i];
        walking = course.obstacleDir[i] === 0 ? 0 : 1;
        const toLeft =
          course.obstacleDir[i] ||
          (Math.abs(walked - o.to) < 1 ? Math.sign(o.to) : Math.sign(o.lateral));
        node.rotation.y += toLeft * (Math.PI / 2);
        node.position.y += Math.sin(Math.PI * this.jolt[i]) * JOLT_HEIGHT;
      } else {
        const c = this.spectators[n - road];
        node.position.set(c.x, c.y, c.z);
        node.rotation.set(0, c.yaw, 0);
        node.scale.setScalar(1);
      }
      node.scale.setScalar(1.12);
      if (this.visible()) this.placeCow(n, slot++, walked * STRIDE, walking, leader, dt);
    }
    this.cowBody.count = this.cowHead.count = slot;
    this.cowLeg.count = slot * 4;
    this.cowBody.instanceMatrix.needsUpdate = true;
    this.cowLeg.instanceMatrix.needsUpdate = true;
    this.cowHead.instanceMatrix.needsUpdate = true;
  }

  /** `node` holds the body pose on entry. @hot @param {number} n cow @param {number} slot instance @param {number} phase @param {number} walking @param {{x:number, z:number}} target @param {number} dt */
  placeCow(n, slot, phase, walking, target, dt) {
    const { node, base, point } = this;
    const facing = node.rotation.y;
    node.position.y += Math.abs(Math.sin(phase)) * 0.04 * walking;
    node.updateMatrix();
    base.copy(node.matrix);
    this.cowBody.setMatrixAt(slot, base);
    const wanted = wrapAngle(
      Math.atan2(node.position.x - target.x, node.position.z - target.z) - facing
    );
    this.headYaw[n] = damp(this.headYaw[n], clamp(wanted, -HEAD_LIMIT, HEAD_LIMIT), 5, dt);
    for (let k = 0; k < 4; k++) {
      point.fromArray(COW_HIPS[k]);
      const swing = Math.sin(phase + (k === 0 || k === 3 ? 0 : Math.PI)) * LEG_SWING * walking;
      this.part(this.cowLeg, 4 * slot + k, swing, 0);
    }
    point.fromArray(COW_HEAD);
    this.part(this.cowHead, slot, Math.sin(this.time * 1.3 + n * 2) * 0.07, this.headYaw[n]);
  }

  /** Child of the cow at `point`. @hot @param {any} mesh @param {number} index @param {number} pitch @param {number} yaw */
  part(mesh, index, pitch, yaw) {
    const { node } = this;
    node.position.copy(this.point);
    node.rotation.set(pitch, yaw, 0);
    node.scale.setScalar(1);
    node.updateMatrix();
    mesh.setMatrixAt(index, node.matrix.premultiply(this.base));
  }
}

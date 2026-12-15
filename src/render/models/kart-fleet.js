// @ts-check
// Draws all karts: one InstancedMesh per part and level of detail, rebuilt every frame.
import {
  BufferGeometry,
  DynamicDrawUsage,
  Euler,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Sphere,
  Vector3,
} from 'three';
import { tuning } from '../../core/config.js';
import { ANIMAL_COUNT, buildAnimal } from './animals.js';
import { KartAnimator } from './kart-animator.js';
import { createContactShadow, createFlames } from './kart-effects.js';
import {
  buildKartGeometry,
  digitMask,
  HEAD_PIVOT,
  STEERING_PIVOT,
  WHEELS,
} from './kart-factory.js';
import { KartMaterial, MAX_KARTS } from './kart-material.js';

const LOD_DISTANCE = [9, 30]; // m, upper bounds of levels 0 and 1
const NEAR_MAX = 3; // karts at level 0; a tight pack would otherwise cost 48k triangles each
const SHADOW_DISTANCE = 12; // m from the player, matches the sun's shadow frustum
const SHADOW_LOD = 2; // in a soft 12 m shadow the far model looks the same at a seventh of the cost
const CULL_RADIUS = 2.5; // m, kart with flames and contact shadow
const ROLL_CENTRE = 0.2; // m above ground
const HEAD_SCALE = 1.18; // animals are bigger than the helmet they replace
const HEAD_RAISE = 0.045; // m, muzzles look over the halo
const HEN = 3; // her head stays level while the kart rolls, like a real hen's
const GHOST_HZ = 1.6;
const FLAME_MIN = 0.02;

/** Instances of one geometry across karts. */
class Batch {
  /** @param {any} geometry @param {any} material @param {number} perKart */
  constructor(geometry, material, perKart) {
    const capacity = MAX_KARTS * perKart;
    this.karts = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.karts.setUsage(DynamicDrawUsage);
    // Vertex data is shared between batches, the instance attribute is not.
    const own = new BufferGeometry();
    for (const name of Object.keys(geometry.attributes)) {
      own.setAttribute(name, geometry.attributes[name]);
    }
    own.setIndex(geometry.index);
    own.setAttribute('iKart', this.karts);
    this.mesh = new InstancedMesh(own, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false; // instances move every frame
    this.mesh.matrixAutoUpdate = false;
    this.count = 0;
  }

  /** @hot @param {any} matrix @param {number} kart */
  push(matrix, kart) {
    this.mesh.setMatrixAt(this.count, matrix);
    this.karts.array[this.count++] = kart;
  }

  /** @hot */
  flush() {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.karts.needsUpdate = true;
    this.count = 0;
  }
}

export class KartFleet {
  constructor() {
    this.group = new Group();
    this.shared = new KartMaterial();
    this.time = { value: 0 };
    this.animators = Array.from({ length: MAX_KARTS }, () => new KartAnimator());
    const make = (/** @type {any} */ geometry, perKart = 1, material = this.shared.material) => {
      const batch = new Batch(geometry, material, perKart);
      this.group.add(batch.mesh);
      return batch;
    };
    const levels = buildKartGeometry();
    this.parts = levels.map((g) => ({
      body: make(g.body),
      wheelFront: make(g.wheelFront, 2),
      wheelRear: make(g.wheelRear, 2),
      steering: g.steering ? make(g.steering) : null,
    }));
    const animals = Array.from({ length: ANIMAL_COUNT }, (_, i) => i);
    /** Heads by distance (near, far) and driver. */
    this.heads = [true, false].map((fine) => animals.map((i) => make(buildAnimal(i, fine))));
    /** Driver of each kart. */
    this.drivers = animals.slice();
    for (const child of this.group.children) child.receiveShadow = true;
    const silhouette = levels[SHADOW_LOD];
    const invisible = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.casters = {
      body: make(silhouette.body, 1, invisible),
      wheelFront: make(silhouette.wheelFront, 2, invisible),
      wheelRear: make(silhouette.wheelRear, 2, invisible),
      head: make(silhouette.head, 1, invisible),
    };
    for (const batch of Object.values(this.casters)) batch.mesh.castShadow = true;
    this.batches = this.parts.flatMap((p) => Object.values(p)).filter((b) => b !== null);
    this.batches.push(...this.heads.flat(), ...Object.values(this.casters));
    const shadow = createContactShadow();
    this.shadow = make(shadow.geometry, 1, shadow.material);
    const flames = createFlames({ value: this.shared.states }, this.time);
    this.flames = make(flames.geometry, 1, flames.material);
    this.flames.mesh.renderOrder = 2;
    this.batches.push(this.shadow, this.flames);
    this.setDrivers(this.drivers);

    this.frustum = new Frustum();
    this.viewProjection = new Matrix4();
    this.sphere = new Sphere(new Vector3(), CULL_RADIUS);
    this.kart = new Matrix4();
    this.body = new Matrix4();
    this.local = new Matrix4();
    this.headMatrix = new Matrix4();
    /** Squared camera distance of each kart, this frame. */
    this.distance2 = new Float32Array(MAX_KARTS);
    this.position = new Vector3();
    this.scale = new Vector3(1, 1, 1);
    this.unit = new Vector3(1, 1, 1);
    this.quaternion = new Quaternion();
    this.euler = new Euler();
  }

  /** Seats an animal in every kart. @param {number[]} drivers */
  setDrivers(drivers) {
    drivers.forEach((driver, i) => {
      this.drivers[i] = driver;
      this.shared.paint(i, driver, digitMask(driver + 1));
    });
  }

  /** @hot @param {import('../../sim/snapshot.js').Snapshot} snapshot @param {number} dt @param {any} camera */
  update(snapshot, dt, camera) {
    this.time.value = (this.time.value + dt) % 1000;
    this.shared.time.value = this.time.value;
    camera.updateMatrixWorld();
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    const player = snapshot.karts[snapshot.playerIdx];
    const count = snapshot.karts.length;
    for (let i = 0; i < count; i++) {
      const k = snapshot.karts[i];
      this.distance2[i] = camera.position.distanceToSquared(k);
    }
    for (let i = 0; i < count; i++) {
      const k = snapshot.karts[i];
      const a = this.animators[i];
      a.update(k, dt);
      const fade = i === snapshot.playerIdx ? snapshot.player.respawn01 : 0;
      const pulse = 0.42 + 0.1 * Math.sin(this.time.value * GHOST_HZ * 2 * Math.PI);
      this.shared.states[i].set(a.brake, a.boost, a.heat, k.ghosting && fade === 0 ? -pulse : fade);
      this.shared.motion[i].set(a.back.x, a.speed01, a.side.x, 0);
      this.sphere.center.set(k.x, k.y, k.z);
      const visible = this.frustum.intersectsSphere(this.sphere);
      const casts =
        this.sphere.center.distanceToSquared(player) < SHADOW_DISTANCE * SHADOW_DISTANCE;
      if (!visible && !casts) continue;
      const lod = this.level(i, count);
      this.placeKart(i, k, a, visible ? this.parts[lod] : null, casts ? this.casters : null);
      if (visible) this.heads[lod === 0 ? 0 : 1][this.drivers[i]].push(this.headMatrix, i);
    }
    for (let i = 0; i < this.batches.length; i++) this.batches[i].flush();
  }

  /** Detail level of kart `i`: by distance, and only the NEAR_MAX nearest at level 0. @hot @param {number} i @param {number} count */
  level(i, count) {
    const d2 = this.distance2[i];
    if (d2 >= LOD_DISTANCE[0] * LOD_DISTANCE[0])
      return d2 < LOD_DISTANCE[1] * LOD_DISTANCE[1] ? 1 : 2;
    let nearer = 0;
    for (let j = 0; j < count; j++) {
      const dj = this.distance2[j];
      if (dj < d2 || (dj === d2 && j < i)) nearer++;
    }
    return nearer < NEAR_MAX ? 0 : 1;
  }

  /** local = translate(x, y, z) * rotate(euler, order YXZ). @hot @param {number} x @param {number} y @param {number} z @param {number} rx @param {number} ry @param {number} rz */
  pose(x, y, z, rx, ry, rz) {
    this.quaternion.setFromEuler(this.euler.set(rx, ry, rz, 'YXZ'));
    return this.local.compose(this.position.set(x, y, z), this.quaternion, this.scale);
  }

  /** @hot @param {number} i @param {import('../../sim/snapshot.js').KartView} k @param {KartAnimator} a @param {any} p visible parts or null @param {any} c shadow casters or null */
  placeKart(i, k, a, p, c) {
    const { kart, body, local } = this;
    const ground = -tuning.kart.hover; // model ground in kart space
    this.quaternion.set(k.qx, k.qy, k.qz, k.qw);
    kart.compose(this.position.set(k.x, k.y, k.z), this.quaternion, this.unit);
    if (k.hit01 > 0) kart.multiply(body.makeRotationY(2 * Math.PI * k.hit01 * k.hit01));

    if (p) {
      this.shadow.push(
        local.multiplyMatrices(kart, this.pose(0, ground - k.height + 0.015, 0, 0, 0, 0)),
        i
      );
    }
    for (let w = 0; w < 4; w++) {
      const [x, y, z] = WHEELS[w];
      const left = x < 0;
      // The wheel model faces +X, so the left side is turned round and spins the other way.
      const turn = (left ? Math.PI : 0) + (w < 2 ? a.wheelSteer : 0);
      const spin = left ? -a.wheelSpin : a.wheelSpin;
      this.pose(x, ground + y + a.wheelLift[w] + a.lift, z, spin, turn, 0);
      local.premultiply(kart);
      if (p) (w < 2 ? p.wheelFront : p.wheelRear).push(local, i);
      if (c) (w < 2 ? c.wheelFront : c.wheelRear).push(local, i);
    }

    const idle = Math.sin(a.time * 71) * 0.0012;
    this.scale.set(1, 1, a.stretch);
    this.pose(0, ground + ROLL_CENTRE + a.lift + a.heave.x + idle, 0, a.pitch.x, 0, a.roll.x);
    this.scale.set(1, 1, 1);
    body.multiplyMatrices(kart, local);
    body.multiply(local.makeTranslation(0, -ROLL_CENTRE, 0));
    p?.body.push(body, i);
    c?.body.push(body, i);
    if (p && a.boost > FLAME_MIN) this.flames.push(body, i);
    const level = this.drivers[i] === HEN ? -a.roll.x * 2.2 : a.headRoll;
    this.scale.setScalar(HEAD_SCALE);
    this.pose(HEAD_PIVOT[0], HEAD_PIVOT[1] + HEAD_RAISE, HEAD_PIVOT[2], 0, a.headYaw, level);
    local.premultiply(body);
    this.scale.setScalar(1);
    this.headMatrix.copy(local);
    c?.head.push(local, i);
    if (!p?.steering) return;
    this.pose(
      STEERING_PIVOT[0],
      STEERING_PIVOT[1],
      STEERING_PIVOT[2],
      -0.38,
      0,
      a.wheelSteer * 3.2
    );
    p.steering.push(local.premultiply(body), i);
  }
}

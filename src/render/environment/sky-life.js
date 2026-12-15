// @ts-check
// Harmless life above the island: hot-air balloons and a flock of gulls.
import { DynamicDrawUsage, Group, InstancedMesh, Object3D } from 'three';
import { buildBalloon, buildGull } from '../models/props-show.js';

const BALLOONS = [
  [-150, 62, 60],
  [120, 85, -190],
  [230, 55, 120],
  [-40, 105, 260],
];
const GULLS = 14;

export class SkyLife {
  /** @param {{x:number, z:number}} centre @param {any} material @param {{value:number}} time */
  constructor(centre, material, time) {
    this.centre = centre;
    this.time = time;
    this.node = new Object3D();
    this.group = new Group();
    this.balloons = new InstancedMesh(buildBalloon(), material, BALLOONS.length);
    this.gulls = new InstancedMesh(buildGull(), material, GULLS);
    for (const mesh of [this.balloons, this.gulls]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  /** @hot */
  update() {
    const { node, centre } = this;
    const t = this.time.value;
    for (let i = 0; i < BALLOONS.length; i++) {
      const b = BALLOONS[i];
      node.position.set(
        centre.x + b[0] + Math.sin(t * 0.05 + i) * 18,
        b[1] + Math.sin(t * 0.3 + i * 2) * 4,
        centre.z + b[2] + Math.cos(t * 0.04 + i) * 18
      );
      node.rotation.set(0, t * 0.05 + i, Math.sin(t * 0.4 + i) * 0.04);
      node.scale.setScalar(1.5);
      node.updateMatrix();
      this.balloons.setMatrixAt(i, node.matrix);
    }
    for (let i = 0; i < GULLS; i++) {
      const flock = i < 8 ? 0 : 1;
      const a = t * (flock ? -0.11 : 0.09) + i * 0.16 + flock * 2;
      const r = (flock ? 150 : 215) + Math.sin(i * 3.1 + t * 0.3) * 9;
      node.position.set(
        centre.x + Math.cos(a) * r,
        24 + i * 1.3 + Math.sin(t * 0.7 + i) * 3,
        centre.z + Math.sin(a) * r
      );
      node.rotation.set(0, flock ? -a : Math.PI - a, flock ? 0.25 : -0.25);
      node.scale.set(1.5, 1.5 * (0.35 + Math.sin(t * 7 + i * 1.3)), 1.5);
      node.updateMatrix();
      this.gulls.setMatrixAt(i, node.matrix);
    }
    this.balloons.instanceMatrix.needsUpdate = true;
    this.gulls.instanceMatrix.needsUpdate = true;
  }
}

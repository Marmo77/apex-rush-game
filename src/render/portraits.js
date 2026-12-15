// @ts-check
// Profile pictures of the drivers, rendered once from the game scene: the player's kart on the
// grid, seen from the front, with each animal in the seat in turn.
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';

const SIZE = 256; // px, square
const FOV = 20;

/**
 * @param {import('./scene.js').GameScene} view
 * @param {any} three WebGLRenderer, already sized
 * @param {import('../sim/snapshot.js').Snapshot} snapshot
 * @param {number} count drivers
 * @returns {string[]} image URL per driver
 */
export function renderPortraits(view, three, snapshot, count) {
  const canvas = three.domElement;
  const camera = new PerspectiveCamera(FOV, canvas.width / canvas.height, 0.1, 600);
  const k = snapshot.karts[snapshot.playerIdx];
  const turn = new Quaternion(k.qx, k.qy, k.qz, k.qw);
  const forward = new Vector3(0, 0, -1).applyQuaternion(turn);
  const right = new Vector3(1, 0, 0).applyQuaternion(turn);
  camera.position
    .set(k.x, k.y + 0.98, k.z)
    .addScaledVector(forward, 2.3)
    .addScaledVector(right, 0.55);
  camera.lookAt(k.x - right.x * 0.04, k.y + 0.74, k.z - right.z * 0.04);
  camera.updateMatrixWorld();

  const out = document.createElement('canvas');
  out.width = out.height = SIZE;
  const ctx = /** @type {CanvasRenderingContext2D} */ (out.getContext('2d'));
  const side = Math.min(canvas.width, canvas.height);
  const sx = (canvas.width - side) / 2;
  const sy = (canvas.height - side) / 2;
  const seated = view.fleet.drivers.slice();
  /** @type {string[]} */
  const urls = [];
  for (let d = 0; d < count; d++) {
    view.fleet.setDrivers([d]);
    view.update(snapshot, 0, camera);
    three.render(view.scene, camera);
    ctx.drawImage(canvas, sx, sy, side, side, 0, 0, SIZE, SIZE); // same task: buffer still valid
    urls.push(out.toDataURL('image/png'));
  }
  view.fleet.setDrivers(seated);
  return urls;
}

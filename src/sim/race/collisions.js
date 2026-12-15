// @ts-check
// Kart against kart: each kart is two circles (nose and tail). Ghosts pass through.
import { tuning } from '../../core/config.js';
import { EventType } from '../../core/enums.js';

/** @typedef {import('../kart/kart-state.js').KartState} KartState */

const REACH = 0.85; // m, circle centres ahead of and behind the kart centre
const RADIUS = 0.85;
const BROAD = 2 * (REACH + RADIUS);
const HEIGHT = 1.2; // m, karts in the air pass over others

const contact = { depth: 0, nx: 0, nz: 0 };

/** Deepest overlap of two karts; normal points from a to b. @hot @param {KartState} a @param {KartState} b */
function overlap(a, b) {
  contact.depth = 0;
  for (let i = -1; i <= 1; i += 2) {
    const ax = a.x - Math.sin(a.yaw) * REACH * i;
    const az = a.z - Math.cos(a.yaw) * REACH * i;
    for (let j = -1; j <= 1; j += 2) {
      const dx = b.x - Math.sin(b.yaw) * REACH * j - ax;
      const dz = b.z - Math.cos(b.yaw) * REACH * j - az;
      const d = Math.sqrt(dx * dx + dz * dz);
      const depth = 2 * RADIUS - d;
      if (depth <= contact.depth || d < 1e-6) continue;
      contact.depth = depth;
      contact.nx = dx / d;
      contact.nz = dz / d;
    }
  }
  return contact.depth > 0;
}

/** @hot @param {KartState} k */
const solid = (k) => k.invulnT <= 0 && k.respawnT <= 0;

/** Separates overlapping karts and exchanges their closing speed. @hot @param {KartState[]} karts @param {import('../../core/events.js').EventQueue} events */
export function collideKarts(karts, events) {
  for (let i = 0; i < karts.length; i++) {
    const a = karts[i];
    if (!solid(a)) continue;
    for (let j = i + 1; j < karts.length; j++) {
      const b = karts[j];
      if (!solid(b) || Math.abs(a.y - b.y) > HEIGHT) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (dx * dx + dz * dz > BROAD * BROAD || !overlap(a, b)) continue;
      resolve(a, b, events);
    }
  }
}

/** @hot @param {KartState} a @param {KartState} b @param {import('../../core/events.js').EventQueue} events */
function resolve(a, b, events) {
  const { depth, nx, nz } = contact;
  const half = depth / 2;
  a.x -= nx * half;
  a.z -= nz * half;
  b.x += nx * half;
  b.z += nz * half;
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing <= 0) return;
  const impulse = (closing * (1 + tuning.kartCollide.restitution)) / 2;
  a.vx -= nx * impulse;
  a.vz -= nz * impulse;
  b.vx += nx * impulse;
  b.vz += nz * impulse;
  if (closing > tuning.rivals.bumpEvent) events.push(EventType.BUMP, a.id, b.id, closing);
}

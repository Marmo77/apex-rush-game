// @ts-check
// Vertical motion, jumps and track walls. Both work in track coordinates.
import { tuning } from '../../core/config.js';
import { EventType } from '../../core/enums.js';
import { clamp01, lerp } from '../../core/math.js';
import { endDrift } from './drift.js';

/** @typedef {import('./kart-state.js').KartState} KartState */
/** @typedef {import('../../core/events.js').EventQueue} EventQueue */
/** @typedef {Pick<import('../track/query.js').TrackQuery, 'query' | 'sampleAt'>} TrackApi */

/**
 * Turns a kart that noses into a wall along it, so holding the throttle never leaves it stuck.
 * @hot @param {KartState} k @param {number} nx outward wall normal @param {number} nz
 */
function alignToWall(k, nx, nz) {
  const fx = -Math.sin(k.yaw);
  const fz = -Math.cos(k.yaw);
  const into = fx * nx + fz * nz;
  if (into <= 0) return;
  const along = fx * k.track.tx + fz * k.track.tz >= 0 ? 1 : -1; // keep the closer direction
  const turn = fz * k.track.tx - fx * k.track.tz >= 0 ? along : -along;
  const rate = turn * tuning.walls.alignYawRate * into;
  if (Math.abs(k.yawRate) < Math.abs(rate) || k.yawRate * rate < 0) k.yawRate = rate;
}

/**
 * Pushes the kart back inside and bounces it. Walls have no height, so nobody jumps over them.
 * @hot @param {KartState} k @param {TrackApi} track @param {EventQueue} events
 */
export function collideWalls(k, track, events) {
  const p = k.track;
  const pen = Math.abs(p.lateral) + tuning.kart.radius - p.wallLat;
  k.wallContact = false;
  if (pen <= 0) return;
  const t = tuning.walls;
  const inv = 1 / Math.sqrt(p.tx * p.tx + p.tz * p.tz);
  const side = p.lateral >= 0 ? 1 : -1;
  const nx = p.tz * inv * side; // outward
  const nz = -p.tx * inv * side;
  k.x -= nx * pen;
  k.z -= nz * pen;
  alignToWall(k, nx, nz);
  const vN = k.vx * nx + k.vz * nz;
  if (vN > 0) {
    const speed = Math.sqrt(k.vx * k.vx + k.vz * k.vz);
    const glance = 1 - vN / speed;
    const impact = clamp01(vN / t.fullImpactSpeed); // scraping costs less than hitting
    const keep = lerp(1, lerp(t.headOnKeep, t.glancingKeep, glance), impact);
    const bounce = -t.restitution * vN;
    k.vx = (k.vx - nx * vN) * keep + nx * bounce;
    k.vz = (k.vz - nz * vN) * keep + nz * bounce;
    if (vN > t.eventMinImpact) {
      events.push(EventType.WALL_HIT, k.id, vN);
      k.driftCharge *= 1 - tuning.drift.wallChargeLoss;
      if (glance < t.headOnGlance) endDrift(k, false, events);
    }
    k.wallContact = speed * glance > t.sparkMinSpeed;
  }
  track.query(k.x, k.z, k.y, p.seg, p);
}

/** Follows the ground, takes off from ledges, lands. @hot @param {KartState} k @param {number} dt @param {EventQueue} events */
export function stepVertical(k, dt, events) {
  const t = tuning.kart;
  const ground = k.track.y;
  if (!k.airborne) {
    const gap = k.groundY + k.vy * dt - ground;
    if (gap <= t.takeoffGap) {
      const groundVy = (ground - k.groundY) / dt;
      k.vy += (groundVy - k.vy) * (1 - Math.exp(-t.groundVyRate * dt));
      k.y = ground + t.hover;
    } else {
      k.airborne = true;
      k.airT = 0;
      events.push(EventType.AIRBORNE, k.id, 1);
    }
  }
  k.groundY = ground;
  if (!k.airborne) return;
  k.airT += dt;
  k.vy -= t.gravity * dt;
  k.y += k.vy * dt;
  if (k.y > ground + t.hover) return;
  const impact = Math.max(0, -k.vy);
  k.y = ground + t.hover;
  k.vy = 0;
  k.airborne = false;
  k.airT = 0;
  if (impact > t.hardLanding) {
    k.vx *= t.hardLandingKeep;
    k.vz *= t.hardLandingKeep;
  }
  events.push(EventType.AIRBORNE, k.id, 0);
  events.push(EventType.LAND, k.id, impact);
}

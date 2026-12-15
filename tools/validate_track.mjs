// Validates a track spec. Usage: node tools/validate_track.mjs [spec.json]
// Prints a report; exit code 1 when any rule fails.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { wrapAngle } from '../src/core/math.js';
import { compileTrack } from '../src/sim/track/spec-compiler.js';

const DEG = 180 / Math.PI;
const NON_ADJACENT_M = 80;

/** Largest heading change between samples that curvature does not explain [deg]. */
function maxHeadingJump({ samples: d }) {
  let worst = 0;
  for (let i = 0; i < d.count; i++) {
    const j = (i + 1) % d.count;
    const turn = wrapAngle(Math.atan2(-d.tz[j], d.tx[j]) - Math.atan2(-d.tz[i], d.tx[i]));
    const [a, b] = [d.curvature[i] * d.step, d.curvature[j] * d.step];
    worst = Math.max(worst, turn - Math.max(a, b), Math.min(a, b) - turn);
  }
  return worst * DEG;
}

function minGap({ samples: d }) {
  let min = Infinity;
  const skip = Math.ceil(NON_ADJACENT_M / d.step);
  for (let i = 0; i < d.count; i++) {
    for (let j = i + skip; j < d.count && d.count - (j - i) >= skip; j++) {
      min = Math.min(min, Math.hypot(d.x[i] - d.x[j], d.z[i] - d.z[j]));
    }
  }
  return min;
}

/** @returns {{ok:boolean, checks:{rule:string, ok:boolean, value:any}[]}} */
export function validateTrack(spec) {
  const track = compileTrack(spec);
  const { limits } = spec;
  const { segments, length, markers, samples, sectorStarts } = track;
  const checks = [];
  const check = (rule, ok, value) => checks.push({ rule, ok, value });

  check('closure residual [m]', track.residual < spec.closure.maxResidualM, track.residual);
  const jump = maxHeadingJump(track);
  check('heading jump < 0.5 deg', jump < 0.5, jump);
  const radius = Math.min(...segments.filter((g) => !g.straight).map((g) => g.radius));
  check(`radius >= ${limits.minCenterlineRadius} m`, radius >= limits.minCenterlineRadius, radius);
  const gap = minGap(track);
  check(
    `non-adjacent gap >= ${limits.minNonAdjacentGapM} m`,
    gap >= limits.minNonAdjacentGapM,
    gap
  );
  const grade = Math.max(...segments.map((g) => (Math.abs(g.dy) / g.length) * 100));
  check(`mean segment grade <= ${limits.maxGradePct}%`, grade <= limits.maxGradePct, grade);
  const bank = Math.atan(Math.max(...samples.slope.map(Math.abs))) * DEG;
  check(`bank <= ${limits.maxBankDeg} deg`, bank <= limits.maxBankDeg, bank);
  const [minLength, maxLength] = limits.targetLengthM;
  check('lap length in range', length >= minLength && length <= maxLength, length);

  const sectors = [...sectorStarts].map(
    (s, k) => (sectorStarts[(k + 1) % sectorStarts.length] - s + length) % length
  );
  const mean = length / sectors.length;
  const balanced = sectors.every((l) => Math.abs(l / mean - 1) <= 0.3);
  check('sectors within 30% of mean', balanced, sectors.map(Math.round).join(' / '));
  const { gates, pickups, obstacles } = markers;
  const reachable = [...gates, ...pickups].every((m) => {
    const i = Math.floor(m.s / samples.step) % samples.count;
    return Math.abs(m.lateral) < samples.wall[m.lateral >= 0 ? 0 : 1][i] - 1.5;
  });
  check('gates and pickups reachable', reachable, gates.length + pickups.length);
  const clear = obstacles.every((o) => (o.s - track.startLineS + length) % length > 40);
  check('no obstacle right after the start', clear, obstacles.length);
  const { boostPads, itemRows, gridSlots, jumps } = markers;
  const spots = [...boostPads, ...itemRows.flat(), ...gridSlots, ...jumps];
  const inside = spots.every((m) => Math.abs(m.lateral) <= samples.halfWidth);
  check('markers on the asphalt', inside, spots.length);
  const order = [...track.checkpoints].map((s) => (s - track.startLineS + length) % length);
  const ordered = order.every((s, i) => i === 0 || s > order[i - 1]);
  check('checkpoints >= 12, ordered', order.length >= 12 && ordered, order.length);
  const onStraight = gridSlots.every((g) => g.s >= 2 && g.s < segments[0].length);
  const { startLineS } = track;
  check('grid on a straight, line >= 40 m in', onStraight && startLineS >= 40, startLineS);
  return { ok: checks.every((c) => c.ok), checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? 'data/track_farm_island.spec.json';
  const { ok, checks } = validateTrack(JSON.parse(fs.readFileSync(file, 'utf8')));
  for (const c of checks) {
    const value = typeof c.value === 'number' ? Number(c.value.toFixed(3)) : c.value;
    console.log(`[track] ${c.ok ? 'ok  ' : 'FAIL'} ${c.rule}: ${value}`);
  }
  console.log(`[track] ${file}: ${ok ? 'OK' : 'FAIL'}`);
  process.exit(ok ? 0 : 1);
}

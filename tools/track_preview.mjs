// Top-down SVG of the compiled track. Usage: node tools/track_preview.mjs [spec.json] [out.svg]
import fs from 'node:fs';
import { createTrackSample } from '../src/sim/track/query.js';
import { compileTrack } from '../src/sim/track/spec-compiler.js';

const file = process.argv[2] ?? 'data/track_farm_island.spec.json';
const outFile = process.argv[3] ?? 'shots/track_topdown.svg';
const track = compileTrack(JSON.parse(fs.readFileSync(file, 'utf8')));
const { samples: d, markers } = track;
const sample = createTrackSample();
const SECTOR_COLORS = ['#27d3ff', '#ffb020', '#ff3df0'];

const at = (s, lateral) => {
  track.sampleAt(s, sample, lateral);
  return { x: sample.x.toFixed(1), y: sample.z.toFixed(1) };
};
const path = (indices, lateralOf) =>
  indices
    .map((i) => at(i * d.step, lateralOf(i)))
    .map((p) => `${p.x},${p.y}`)
    .join(' ');
const all = Array.from({ length: d.count }, (_, i) => i);
const loop = (lateralOf, style) =>
  `<polygon points="${path(all, lateralOf)}" fill="none" ${style}/>`;
const dot = (m, r, color) => {
  const p = at(m.s, m.lateral);
  return `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${color}"/>`;
};
const text = (s, label, size, lateral) => {
  const p = at(s, lateral);
  return `<text x="${p.x}" y="${p.y}" font-size="${size}">${label}</text>`;
};

const kerbs = [1, -1].flatMap((sign, side) =>
  all
    .filter((i) => d.kerbEdge[side][i] > d.halfWidth)
    .map((i) => dot({ s: i * d.step, lateral: sign * 8.6 }, 1.2, i % 2 ? '#f33' : '#fff'))
);
const sectors = all.map((i) =>
  dot({ s: i * d.step, lateral: 0 }, 1, SECTOR_COLORS[track.sectorOf(i * d.step)])
);
const pad = 60;
const [x0, z0] = [Math.min(...d.x) - pad, Math.min(...d.z) - pad];
const [w, h] = [Math.max(...d.x) + pad - x0, Math.max(...d.z) + pad - z0];
const [a, b] = [at(track.startLineS, 8), at(track.startLineS, -8)];

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${z0} ${w} ${h}" font-family="sans-serif" fill="#f3f1ea" text-anchor="middle">
<rect x="${x0}" y="${z0}" width="${w}" height="${h}" fill="#1c2a22"/>
${loop((i) => d.wall[0][i], 'stroke="#8a93a8"')}
${loop((i) => -d.wall[1][i], 'stroke="#8a93a8"')}
${loop(() => 0, 'stroke="#3b4050" stroke-width="16"')}
${sectors.join('')}
${kerbs.join('')}
${loop((i) => track.line[i], 'stroke="#d7ff2e"')}
${markers.boostPads.map((m) => dot(m, 3.5, '#27d3ff')).join('')}
${markers.itemRows.flatMap((row) => row.map((m) => dot(m, 1.6, '#ffb020'))).join('')}
${markers.gates.map((m) => dot(m, 4, '#27d3ff')).join('')}
${markers.pickups.map((m) => dot(m, 2.5, '#ff7a1f')).join('')}
${markers.obstacles.map((m) => dot(m, 2.5, '#fff')).join('')}
${markers.gridSlots.map((m) => dot(m, 1.6, '#fff')).join('')}
${[...track.checkpoints].map((s, i) => text(s, i, 10, -26)).join('')}
${track.segments.map((g) => text(g.s0 + g.length / 2, g.id, 9, 30)).join('')}
${[...track.sectorStarts].map((s, i) => text(s + 12, `S${i + 1}`, 20, 48)).join('')}
<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#fff" stroke-width="3"/>
</svg>
`;
fs.writeFileSync(outFile, svg);
console.log(`[preview] ${outFile} (${Math.round(track.length)} m)`);

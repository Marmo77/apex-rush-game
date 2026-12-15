// Static budgets: bundle size, single file, forbidden patterns.
// Usage: node tools/perf_budget.mjs [--static]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripComments, walk } from './lib/source.mjs';

const MAX_BYTES = 1_000_000;
const MAX_GZIP = 450_000;

/** [layer regex, pattern, reason] */
const FORBIDDEN = [
  [/^src\/sim\//, /\bMath\.random\b/, 'use core/rng.js'],
  [/^src\/(sim|core)\//, /\bDate\.now\b|\bnew Date\b|\bperformance\b/, 'sim/core must not read wall time'],
  [/^src\/(sim|core)\//, /\b(window|document|navigator|localStorage)\s*[.[(]/, 'no DOM globals in sim/core'],
  [/^src\//, /\bfetch\s*\(|\bXMLHttpRequest\b/, 'offline-first: no network'],
  [/^src\//, /https?:\/\//, 'offline-first: no external URLs'],
  [/^src\//, /\bsetInterval\s*\(/, 'no timers for game logic'],
]; // prettier-ignore

/** @param {string} rel @param {string} code */
export function scanSource(rel, code) {
  const clean = stripComments(code);
  return FORBIDDEN.filter(([where, what]) => where.test(rel) && what.test(clean)).map(
    ([, , why]) => `${rel}: forbidden pattern (${why})`
  );
}

/** @param {string} root */
function checkBundle(root) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html')))
    return ['dist/index.html missing: run npm run build'];
  const errors = [];
  const files = walk(dist, /./);
  if (files.length !== 1) errors.push(`dist must hold exactly 1 file, found ${files.length}`);
  const html = fs.readFileSync(path.join(dist, 'index.html'));
  const gzip = zlib.gzipSync(html).length;
  console.log(
    `[budget] dist/index.html ${html.length} B (max ${MAX_BYTES}), gzip ${gzip} B (max ${MAX_GZIP})`
  );
  if (html.length > MAX_BYTES) errors.push('bundle exceeds the size budget');
  if (gzip > MAX_GZIP) errors.push('bundle exceeds the gzip budget');
  if (/<script[^>]+\bsrc=|<link[^>]+rel="?(stylesheet|modulepreload)/.test(html.toString())) {
    errors.push('dist/index.html references external files');
  }
  return errors;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const errors = checkBundle(root);
  for (const file of walk(path.join(root, 'src'), /\.(js|css)$/)) {
    const rel = path.relative(root, file).replaceAll('\\', '/');
    errors.push(...scanSource(rel, fs.readFileSync(file, 'utf8')));
  }
  for (const e of errors) console.error(`[budget] ${e}`);
  console.log(`[budget] ${errors.length ? 'FAIL' : 'OK'}`);
  process.exit(errors.length ? 1 : 0);
}

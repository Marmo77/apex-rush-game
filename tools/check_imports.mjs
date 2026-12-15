// Enforces module layers and rejects import cycles.
// Usage: node tools/check_imports.mjs [--root <dir>]   exit code 1 on violation
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripComments, walk } from './lib/source.mjs';

/** layer -> layers it may import from. `main` (src/main.js) may import everything. */
const ALLOWED = {
  core: ['core', 'data'],
  sim: ['core', 'sim', 'data'],
  game: ['core', 'sim', 'game'],
  render: ['core', 'sim', 'render', 'three'],
  ui: ['core', 'game', 'ui', 'snapshot', 'design', 'css'],
  audio: ['core', 'audio', 'snapshot'],
  main: ['core', 'sim', 'game', 'render', 'ui', 'audio', 'three', 'data', 'css'],
};

const IMPORT_RE = /(?:\bimport\s*\(\s*|\bimport\s+|\bfrom\s*|@import\s+)(['"`])([^'"`]+)\1/g;

/** @param {string} rel path relative to the project root, '/' separated */
function layerOf(rel) {
  if (rel === 'src/main.js') return 'main';
  if (rel === 'src/sim/snapshot.js') return 'snapshot';
  const [top, second, third] = rel.split('/');
  if (top === 'src') return third ? second : `unknown:${rel}`;
  return top;
}

/** @param {string} root @param {string} file @param {string} spec */
function resolve(root, file, spec) {
  if (!spec.startsWith('.')) {
    const bare = spec === 'three' || spec.startsWith('three/');
    return { layer: bare ? 'three' : `package:${spec}`, rel: null };
  }
  const rel = path.relative(root, path.resolve(path.dirname(file), spec)).replaceAll('\\', '/');
  const layer = layerOf(rel);
  return { layer, rel };
}

/** @param {Map<string, string[]>} graph */
function findCycles(graph) {
  const cycles = [];
  const done = new Set();
  const stack = [];
  const visit = (node) => {
    if (done.has(node)) return;
    const at = stack.indexOf(node);
    if (at >= 0) {
      cycles.push([...stack.slice(at), node].join(' -> '));
      return;
    }
    stack.push(node);
    for (const next of graph.get(node) ?? []) visit(next);
    stack.pop();
    done.add(node);
  };
  for (const node of graph.keys()) visit(node);
  return cycles;
}

/** @param {string} root @returns {{files:number, errors:string[]}} */
export function checkImports(root) {
  const errors = [];
  const graph = new Map();
  const files = walk(path.join(root, 'src'), /\.(js|css)$/);
  for (const file of files) {
    const rel = path.relative(root, file).replaceAll('\\', '/');
    const layer = layerOf(rel);
    const allowed = ALLOWED[layer === 'snapshot' ? 'sim' : layer];
    if (!allowed) {
      errors.push(`${rel}: file is outside the known layers`);
      continue;
    }
    const deps = [];
    for (const [, , spec] of stripComments(fs.readFileSync(file, 'utf8')).matchAll(IMPORT_RE)) {
      const target = resolve(root, file, spec);
      const sameOrAllowed =
        allowed.includes(target.layer) || (target.layer === 'snapshot' && allowed.includes('sim'));
      if (!sameOrAllowed)
        errors.push(`${rel}: ${layer} must not import '${spec}' (${target.layer})`);
      if (target.rel) deps.push(target.rel);
    }
    graph.set(rel, deps);
  }
  for (const cycle of findCycles(graph)) errors.push(`import cycle: ${cycle}`);
  return { files: files.length, errors };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv.indexOf('--root');
  const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const { files, errors } = checkImports(flag > 0 ? path.resolve(process.argv[flag + 1]) : here);
  for (const e of errors) console.error(`[imports] ${e}`);
  console.log(`[imports] ${files} files, ${errors.length} violation(s)`);
  process.exit(errors.length ? 1 : 0);
}

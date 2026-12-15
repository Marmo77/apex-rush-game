import fs from 'node:fs';
import path from 'node:path';

/** Files under `dir` (recursive, sorted) whose name matches. @param {string} dir @param {RegExp} match */
export function walk(dir, match) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && match.test(e.name))
    .map((e) => path.join(e.parentPath, e.name))
    .sort();
}

/** Removes comments but keeps strings intact. @param {string} code */
export function stripComments(code) {
  return code.replace(
    /(['"`])(?:\\.|(?!\1)[^\\])*\1|\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g,
    (m, quote) => (quote ? m : ' ')
  );
}

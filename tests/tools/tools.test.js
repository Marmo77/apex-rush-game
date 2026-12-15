import { spawnSync } from 'node:child_process';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { checkImports } from '../../tools/check_imports.mjs';
import hot from '../../tools/eslint/hot-rule.mjs';
import { scanSource } from '../../tools/perf_budget.mjs';

const FIXTURE = 'tests/fixtures/bad_imports';

describe('check_imports', () => {
  it('passes on the real source tree', () => {
    expect(checkImports('.').errors).toEqual([]);
  });

  it('negative: reports layer violations and cycles, ignores comments', () => {
    expect(checkImports(FIXTURE).errors).toEqual([
      "src/sim/bad.js: sim must not import 'three' (three)",
      "src/sim/bad.js: sim must not import '../render/draw.js' (render)",
      'import cycle: src/core/a.js -> src/core/b.js -> src/core/a.js',
    ]);
  });

  it('negative: the CLI exits with code 1', () => {
    const cli = spawnSync(process.execPath, ['tools/check_imports.mjs', '--root', FIXTURE]);
    expect(cli.status).toBe(1);
  });
});

describe('@hot lint rule', () => {
  const lint = (code) =>
    new Linter()
      .verify(code, { plugins: { apex: hot }, rules: { 'apex/no-hot-alloc': 'error' } })
      .map((m) => m.message.split(' allocates')[0]);

  it('flags allocations in functions, methods and arrow functions', () => {
    expect(lint('/** @hot */ function f(a) { return new Foo(a); }')).toEqual(['`new`']);
    expect(lint('class A { /** @hot */ m(a) { a.x = {}; a.y = [1, ...a.z]; } }')).toEqual([
      'Object literal',
      'Array literal',
      'Spread',
    ]);
    expect(lint('/** @hot */ export const f = (a) => a.map((v) => v);')).toEqual([
      '.map()',
      'Closure',
    ]);
  });

  it('leaves unmarked code and throws alone', () => {
    expect(lint('class A { /** @hot */ a() {} b() { return []; } }')).toEqual([]);
    expect(lint('/** @hot */ function f() { throw new Error(`x${1}`); }')).toEqual([]);
  });
});

describe('forbidden patterns', () => {
  it('catches nondeterminism and network access', () => {
    expect(scanSource('src/sim/a.js', 'const x = Math.random();')).toHaveLength(1);
    expect(scanSource('src/sim/a.js', 'const t = performance.now();')).toHaveLength(1);
    expect(scanSource('src/sim/a.js', '// Math.random() is banned')).toEqual([]);
    expect(scanSource('src/render/a.js', 'Math.random()')).toEqual([]);
    expect(scanSource('src/ui/a.js', "fetch('x')")).toHaveLength(1);
  });
});

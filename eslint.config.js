import hot from './tools/eslint/hot-rule.mjs';

const names = (list) => Object.fromEntries(list.split(' ').map((n) => [n, 'readonly']));
const browser = names(
  'window document navigator location performance requestAnimationFrame URLSearchParams HTMLElement console'
);
const node = names('process console URL performance setTimeout Event EventTarget structuredClone');

/** The useful subset of eslint:recommended; @eslint/js is not an approved dependency. */
const correctness = {
  'constructor-super': 'error',
  'no-cond-assign': 'error',
  'no-const-assign': 'error',
  'no-constant-condition': 'error',
  'no-dupe-args': 'error',
  'no-dupe-class-members': 'error',
  'no-dupe-else-if': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-duplicate-imports': 'error',
  'no-empty': 'error',
  'no-fallthrough': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'no-loss-of-precision': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'no-sparse-arrays': 'error',
  'no-this-before-super': 'error',
  'no-undef': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-unused-vars': 'error',
  'no-var': 'error',
  'prefer-const': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  eqeqeq: 'error',
};

export default [
  { ignores: ['node_modules', 'dist', 'tests/fixtures'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  { files: ['**/*.{js,mjs}'], languageOptions: { globals: node }, rules: correctness },
  {
    // page.evaluate() callbacks run in the browser
    files: ['tools/e2e_smoke.mjs'],
    languageOptions: {
      globals: { ...browser, ...names('innerHeight HTMLCanvasElement') },
    },
  },
  {
    files: ['src/**/*.js'],
    plugins: { apex: hot },
    languageOptions: { globals: browser },
    rules: {
      'apex/no-hot-alloc': 'error',
      'no-console': 'error',
      'max-lines': ['error', 400],
      'max-lines-per-function': ['error', 60],
    },
  },
  {
    // Pure layers: no DOM. Devices and targets are injected from main.js.
    files: ['src/core/**/*.js', 'src/sim/**/*.js'],
    languageOptions: {
      globals: Object.fromEntries(Object.keys({ ...browser, ...node }).map((k) => [k, 'off'])),
    },
  },
];

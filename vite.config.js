import fs from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  server: {
    // node_modules is a junction to a folder outside the project
    fs: { allow: ['.', fs.realpathSync('node_modules')] },
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 1e9,
    reportCompressedSize: false,
  },
  test: {
    include: ['tests/**/*.test.js'],
  },
});

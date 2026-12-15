// Installs npm dependencies OUTSIDE OneDrive and links them back.
// Plain `npm install` deletes a node_modules junction ("Removing non-directory"),
// so the install runs in an external folder and the junction is (re)created here.
// Usage: npm run setup   (works on a fresh clone; needs only Node + npm)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cacheBase = process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.cache');
const store = process.env.APEX_DEPS_DIR ?? path.join(cacheBase, 'apex-rush-deps');
const link = path.join(root, 'node_modules');
const target = path.join(store, 'node_modules');
const lock = 'package-lock.json';

fs.mkdirSync(store, { recursive: true });
fs.copyFileSync(path.join(root, 'package.json'), path.join(store, 'package.json'));
if (fs.existsSync(path.join(root, lock))) {
  fs.copyFileSync(path.join(root, lock), path.join(store, lock));
}

// `npm install` respects the lockfile and also updates it when package.json changed.
execSync('npm install --no-audit --no-fund', { cwd: store, stdio: 'inherit' });
fs.copyFileSync(path.join(store, lock), path.join(root, lock));

const stat = fs.lstatSync(link, { throwIfNoEntry: false });
if (stat?.isSymbolicLink()) {
  fs.unlinkSync(link); // removes the link only, never its target
} else if (stat) {
  console.log('[setup] replacing a real node_modules folder with a junction');
  fs.rmSync(link, { recursive: true, force: true });
}
fs.symlinkSync(target, link, 'junction');
console.log(`[setup] node_modules -> ${target}`);

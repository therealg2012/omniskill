/**
 * Build the app into one executable file.
 *   node scripts/build-exe.js                -> dist/OmniSkill.exe (Windows)
 *   node scripts/build-exe.js node22-linux-x64 -> dist/omniskill (local test)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { ROOT } from '../server/paths.js';

const target = process.argv[2] || 'node22-win-x64';
const isWindows = target.includes('win');
const outDir = path.join(ROOT, 'dist');
const bundle = path.join(ROOT, 'build', 'app.cjs');
const outFile = path.join(outDir, isWindows ? 'OmniSkill.exe' : 'omniskill');

fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

console.log(`Bundling server/ into ${path.relative(ROOT, bundle)} ...`);
buildSync({
  entryPoints: [path.join(ROOT, 'server', 'index.js')],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  logLevel: 'warning',
  logOverride: { 'empty-import-meta': 'silent' },
});

console.log(`Packing ${target} -> ${path.relative(ROOT, outFile)} ...`);
const pkgBin = path.join(ROOT, 'node_modules', '@yao-pkg', 'pkg', 'lib-es5', 'bin.js');
execFileSync(
  process.execPath,
  [
    pkgBin,
    ROOT,
    '--targets',
    target,
    '--output',
    outFile,
    '--compress',
    'GZip',
    // No bytecode: a binary built on one OS must run on another.
    '--no-bytecode',
    '--public-packages',
    '*',
    '--public',
  ],
  { cwd: ROOT, stdio: 'inherit' },
);

const size = (fs.statSync(outFile).size / 1024 / 1024).toFixed(1);
console.log(`Done: ${path.relative(ROOT, outFile)} (${size} MB)`);

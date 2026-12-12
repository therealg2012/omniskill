/** One-time setup: check Node, install packages, look for OmniRoute. */
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ensureDirs } from '../server/paths.js';

const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  console.error(`Node ${process.versions.node} is too old. Install Node.js 20 or newer.`);
  process.exit(1);
}
console.log(`Node ${process.versions.node}: ok`);

if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
  console.log('Installing packages...');
  execSync('npm install --no-audit --no-fund', { cwd: ROOT, stdio: 'inherit' });
}

ensureDirs();
if (!fs.existsSync(path.join(ROOT, '.env'))) {
  fs.copyFileSync(path.join(ROOT, '.env.example'), path.join(ROOT, '.env'));
  console.log('Created .env from .env.example');
}

console.log('Checking OmniRoute on http://localhost:20128 ...');
const probe = spawnSync(
  process.execPath,
  [
    '-e',
    `fetch('http://localhost:20128/v1/models')
       .then(r=>{console.log('up:'+r.status);process.exit(0)})
       .catch(e=>{console.log('down');process.exit(0)})`,
  ],
  { encoding: 'utf8' },
);
process.stdout.write(probe.stdout || '');
if ((probe.stdout || '').includes('down')) {
  console.log('\nOmniRoute is not running. Start it with:\n  npm i -g omniroute\n  omniroute\n');
}

console.log('\nSetup done. Start the agent with:');
console.log(process.platform === 'win32' ? '  start.bat' : '  ./start.sh');
console.log('Then open http://localhost:3000\n');

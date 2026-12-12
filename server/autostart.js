/** Start OmniRoute for the user when the packaged app starts. */
import { exec, spawn, spawnSync } from 'node:child_process';
import { checkOmniRoute } from './omniroute.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function hasCommand(name) {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(finder, [name], { encoding: 'utf8' });
  return result.status === 0;
}

function runDetached(command, args) {
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    /* The command is not on this PC. */
  }
}

export function openBrowser(url) {
  if (process.platform === 'win32') exec(`start "" "${url}"`, () => {});
  else if (process.platform === 'darwin') exec(`open "${url}"`, () => {});
  else if (hasCommand('xdg-open')) runDetached('xdg-open', [url]);
}

function startGateway() {
  const command = hasCommand('omniroute') ? 'omniroute' : 'npx -y omniroute';
  if (process.platform === 'win32') {
    exec(`start "OmniRoute" cmd /k ${command}`, () => {});
  } else {
    runDetached('sh', ['-c', command]);
  }
}

/**
 * Make sure OmniRoute answers. Start it when it is not running.
 * Returns true when the gateway answers.
 */
export async function ensureOmniRoute(settings, log = console.log) {
  if ((await checkOmniRoute(settings)).up) return true;

  if (!hasCommand('npm')) {
    log('Node.js is not installed, so OmniRoute cannot start.');
    log('Install Node.js from https://nodejs.org, then open this file again.');
    openBrowser('https://nodejs.org/en/download');
    return false;
  }

  log('OmniRoute is not running. Starting it in a new window…');
  log('The first start can take a minute.');
  startGateway();

  for (let i = 0; i < 45; i += 1) {
    await sleep(2000);
    if ((await checkOmniRoute(settings)).up) {
      log('OmniRoute is ready.');
      return true;
    }
  }
  log('OmniRoute did not answer in 90 seconds. Read the OmniRoute window.');
  return false;
}

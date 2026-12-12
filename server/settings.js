import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.js';

const FILE = path.join(ROOT, 'data', 'settings.json');

const DEFAULTS = {
  baseUrl: process.env.OMNIROUTE_BASE_URL || 'http://localhost:20128/v1',
  apiKey: process.env.OMNIROUTE_API_KEY || '',
  model: process.env.OMNIROUTE_MODEL || 'auto',
  githubToken: process.env.GITHUB_TOKEN || '',
  allowShell: false,
  temperature: 0.6,
  maxRounds: 8,
  workspace: 'workspace',
};

export function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    saved = {};
  }
  return { ...DEFAULTS, ...saved };
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2));
  return next;
}

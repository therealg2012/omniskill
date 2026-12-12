import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/*
 * The source runs as ESM (__dirname is undefined).
 * The .exe runs a CJS bundle (__dirname is set) inside a read-only snapshot.
 */
const BUNDLE_ROOT =
  typeof __dirname === 'string'
    ? path.resolve(__dirname, '..')
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Read-only app files: public/ and the starter skills. In the .exe they are in the snapshot. */
export const BUNDLE_DIR = BUNDLE_ROOT;

/** Writable files. Next to the source, or next to OmniSkill.exe. */
export const ROOT = process.pkg ? path.dirname(process.execPath) : BUNDLE_ROOT;

export const PUBLIC_DIR = path.join(BUNDLE_DIR, 'public');
export const SKILLS_DIR = path.join(ROOT, 'skills');
export const DATA_DIR = path.join(ROOT, 'data');
export const WORKSPACE_DIR = path.join(ROOT, 'workspace');

const STARTER_SKILLS = ['web-research'];

export function ensureDirs() {
  for (const dir of [SKILLS_DIR, DATA_DIR, WORKSPACE_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  seedSkills();
}

/** First run of the .exe: put the starter skill next to it. */
function seedSkills() {
  if (path.resolve(SKILLS_DIR) === path.resolve(path.join(BUNDLE_DIR, 'skills'))) return;
  for (const name of STARTER_SKILLS) {
    const dest = path.join(SKILLS_DIR, name);
    if (fs.existsSync(path.join(dest, 'SKILL.md'))) continue;
    try {
      copyDir(path.join(BUNDLE_DIR, 'skills', name), dest);
    } catch {
      /* No starter skill in this build. */
    }
  }
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dest);
    else fs.writeFileSync(dest, fs.readFileSync(src));
  }
}

/** Keep every file path inside base. Returns null when the path escapes. */
export function safeJoin(base, relative) {
  const target = path.resolve(base, relative || '.');
  const root = path.resolve(base);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

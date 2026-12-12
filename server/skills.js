/** Installed skills live in ./skills/<slug>/ with a SKILL.md at the root. */
import fs from 'node:fs';
import path from 'node:path';
import { SKILLS_DIR, safeJoin } from './paths.js';
import { parseFrontmatter, downloadRepoFiles } from './github.js';

const MAX_SKILLS_PER_REPO = Number(process.env.MAX_SKILLS_PER_REPO) || 1000;

export function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'skill';
}

function readSkillMeta(dirName) {
  const dir = path.join(SKILLS_DIR, dirName);
  let text = '';
  try {
    text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  } catch {
    return null;
  }
  const meta = parseFrontmatter(text);
  let description = meta.description || '';
  if (!description) {
    const para = text.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#') && !l.startsWith('---'));
    description = (para || '').trim().slice(0, 240);
  }
  let source = '';
  try {
    source = fs.readFileSync(path.join(dir, '.source'), 'utf8').trim();
  } catch {
    source = 'local';
  }
  return {
    name: dirName,
    title: meta.name || dirName,
    description,
    source,
    files: countFiles(dir),
  };
}

function countFiles(dir) {
  let count = 0;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      if (entry.isDirectory()) walk(path.join(d, entry.name));
      else count += 1;
    }
  };
  try {
    walk(dir);
  } catch {
    return 0;
  }
  return count;
}

export function listSkills() {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  return fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => readSkillMeta(d.name))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getSkill(name) {
  const dir = safeJoin(SKILLS_DIR, name);
  if (!dir || !fs.existsSync(dir)) return null;
  let text;
  try {
    text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  } catch {
    return null;
  }
  return { name, dir, text, meta: readSkillMeta(name) };
}

export function readSkillFile(name, relative) {
  const dir = safeJoin(SKILLS_DIR, name);
  if (!dir) throw new Error('Invalid skill name.');
  const file = safeJoin(dir, relative);
  if (!file || !fs.existsSync(file)) throw new Error(`File not found in skill "${name}": ${relative}`);
  const stat = fs.statSync(file);
  if (stat.isDirectory()) throw new Error(`${relative} is a folder.`);
  return fs.readFileSync(file, 'utf8').slice(0, 60000);
}

export function listSkillFiles(name) {
  const dir = safeJoin(SKILLS_DIR, name);
  if (!dir) throw new Error('Invalid skill name.');
  const out = [];
  const walk = (d, prefix = '') => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(d, entry.name), rel);
      else out.push(rel);
    }
  };
  walk(dir);
  return out.slice(0, 400);
}

export function removeSkill(name) {
  const dir = safeJoin(SKILLS_DIR, name);
  if (!dir || dir === path.resolve(SKILLS_DIR)) throw new Error('Invalid skill name.');
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

/**
 * Download a GitHub repo and import every SKILL.md folder it contains.
 * Returns { repo, imported: [names] }.
 */
export async function installFromRepo(fullName, { branch, token } = {}) {
  const repo = String(fullName || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Use the form owner/repo, for example anthropics/skills.');

  const files = await downloadRepoFiles(repo, branch, token);
  const allSkillFiles = files
    .filter((f) => /(^|\/)SKILL\.md$/i.test(f.path))
    .sort((a, b) => a.path.localeCompare(b.path));
  if (!allSkillFiles.length) throw new Error(`${repo} has no SKILL.md file, so it is not a skill repo.`);
  const skillFiles = allSkillFiles.slice(0, MAX_SKILLS_PER_REPO);

  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  const imported = [];

  for (const skillFile of skillFiles) {
    const folder = skillFile.path.replace(/\/?SKILL\.md$/i, '');
    const text = skillFile.read().toString('utf8');
    const meta = parseFrontmatter(text);
    const baseName = folder ? path.posix.basename(folder) : repo.split('/')[1];
    const slug = slugify(meta.name || baseName);
    const target = path.join(SKILLS_DIR, slug);
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });

    const scope = folder ? folder + '/' : '';
    for (const file of files) {
      if (scope && !file.path.startsWith(scope)) continue;
      if (!scope && /(^|\/)(package-lock\.json|yarn\.lock)$/i.test(file.path)) continue;
      const rel = scope ? file.path.slice(scope.length) : file.path;
      if (!rel || rel === '.source') continue;
      const dest = safeJoin(target, rel);
      if (!dest) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, file.read());
    }
    if (!fs.existsSync(path.join(target, 'SKILL.md'))) {
      fs.writeFileSync(path.join(target, 'SKILL.md'), text);
    }
    fs.writeFileSync(path.join(target, '.source'), `${repo}/${folder || ''}`.replace(/\/$/, ''));
    imported.push(slug);
  }

  return { repo, imported, skipped: allSkillFiles.length - skillFiles.length, total: allSkillFiles.length };
}

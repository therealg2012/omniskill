/** GitHub helpers: search repos, download a repo zip, read the SKILL.md front matter. */
import AdmZip from 'adm-zip';

const API = 'https://api.github.com';

function headers(token) {
  const h = { 'User-Agent': 'omniskill-agent', Accept: 'application/vnd.github+json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function fail(res) {
  const msg =
    res.status === 403 || res.status === 429
      ? 'GitHub rate limit reached. Add a GitHub token in Settings to get 5000 requests an hour.'
      : res.status === 404
        ? 'Repository or path not found. Use the form owner/repo.'
        : `GitHub error ${res.status}`;
  throw new Error(msg);
}

export async function searchRepos(query, token) {
  const q = encodeURIComponent(`${query} skills`);
  const res = await fetch(`${API}/search/repositories?q=${q}&sort=stars&order=desc&per_page=20`, {
    headers: headers(token),
  });
  if (!res.ok) fail(res);
  const data = await res.json();
  return (data.items || []).map((r) => ({
    full_name: r.full_name,
    description: r.description,
    stars: r.stargazers_count,
    branch: r.default_branch,
    url: r.html_url,
  }));
}

/** Code search finds every SKILL.md on GitHub. It needs a token. */
export async function searchSkillFiles(query, token) {
  if (!token) throw new Error('Code search needs a GitHub token. Add one in Settings.');
  const q = encodeURIComponent(`filename:SKILL.md ${query}`.trim());
  const res = await fetch(`${API}/search/code?q=${q}&per_page=30`, { headers: headers(token) });
  if (!res.ok) fail(res);
  const data = await res.json();
  return (data.items || []).map((i) => ({
    full_name: i.repository.full_name,
    path: i.path,
    stars: i.repository.stargazers_count,
    url: i.html_url,
  }));
}

export async function getRepo(fullName, token) {
  const res = await fetch(`${API}/repos/${fullName}`, { headers: headers(token) });
  if (!res.ok) fail(res);
  return res.json();
}

/** Download a repo as zip. Returns [{ path, size, read() }]. */
export async function downloadRepoFiles(fullName, branch, token) {
  const ref = branch || (await getRepo(fullName, token)).default_branch;
  const res = await fetch(`https://codeload.github.com/${fullName}/zip/refs/heads/${ref}`, {
    headers: headers(token),
  });
  if (!res.ok) fail(res);
  const zip = new AdmZip(Buffer.from(await res.arrayBuffer()));
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (!entries.length) throw new Error('The repository zip is empty.');

  const prefix = entries[0].entryName.split('/')[0] + '/';
  const files = [];
  for (const entry of entries) {
    const rel = entry.entryName.startsWith(prefix) ? entry.entryName.slice(prefix.length) : entry.entryName;
    if (!rel || rel.startsWith('.git/')) continue;
    if (rel.includes('node_modules/')) continue;
    if (entry.header.size > 3 * 1024 * 1024) continue;
    files.push({ path: rel, size: entry.header.size, read: () => entry.getData() });
  }
  return files;
}

const unquote = (value) => value.replace(/^["']|["']$/g, '').trim();

/** Small YAML reader: flat keys plus `>` and `|` block values. */
export function parseFrontmatter(text) {
  const meta = {};
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return meta;
  let key = null;
  for (const raw of match[1].split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(raw);
    if (pair) {
      key = pair[1].toLowerCase();
      const value = pair[2].trim();
      meta[key] = /^[>|][+-]?$/.test(value) ? '' : unquote(value);
    } else if (key && /^\s+/.test(raw)) {
      meta[key] = meta[key] ? `${meta[key]} ${raw.trim()}` : raw.trim();
    } else {
      key = null;
    }
  }
  return meta;
}

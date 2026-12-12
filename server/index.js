import 'dotenv/config';
import express from 'express';
import { PUBLIC_DIR, ensureDirs } from './paths.js';
import { loadSettings, saveSettings } from './settings.js';
import { listSkills, removeSkill, installFromRepo } from './skills.js';
import { searchRepos, searchSkillFiles } from './github.js';
import { checkOmniRoute } from './omniroute.js';
import { runAgent } from './agent.js';
import { ensureOmniRoute, openBrowser } from './autostart.js';

ensureDirs();

const app = express();
app.use(express.json({ limit: '4mb' }));
app.use(express.static(PUBLIC_DIR, { maxAge: 0, fallthrough: true }));

const publicSettings = (s) => ({
  baseUrl: s.baseUrl,
  model: s.model,
  hasApiKey: Boolean(s.apiKey),
  hasGithubToken: Boolean(s.githubToken),
  allowShell: s.allowShell,
  temperature: s.temperature,
  maxRounds: s.maxRounds,
});

app.get('/api/status', async (_req, res) => {
  const settings = loadSettings();
  const health = await checkOmniRoute(settings);
  res.json({ omniroute: health, settings: publicSettings(settings), skills: listSkills().length });
});

app.get('/api/settings', (_req, res) => res.json(publicSettings(loadSettings())));

app.post('/api/settings', (req, res) => {
  const patch = {};
  for (const key of ['baseUrl', 'model', 'temperature', 'maxRounds', 'allowShell']) {
    if (req.body[key] !== undefined) patch[key] = req.body[key];
  }
  if (typeof req.body.apiKey === 'string' && req.body.apiKey !== '') patch.apiKey = req.body.apiKey;
  if (typeof req.body.githubToken === 'string' && req.body.githubToken !== '') patch.githubToken = req.body.githubToken;
  if (req.body.clearApiKey) patch.apiKey = '';
  if (req.body.clearGithubToken) patch.githubToken = '';
  res.json(publicSettings(saveSettings(patch)));
});

app.get('/api/skills', (_req, res) => res.json(listSkills()));

app.post('/api/skills/install', async (req, res) => {
  try {
    const settings = loadSettings();
    const result = await installFromRepo(req.body.repo, { branch: req.body.branch, token: settings.githubToken });
    res.json({ ok: true, ...result, skills: listSkills() });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/api/skills/:name', (req, res) => {
  try {
    res.json({ ok: removeSkill(req.params.name), skills: listSkills() });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/github/search', async (req, res) => {
  const settings = loadSettings();
  const query = String(req.query.q || '').trim() || 'awesome claude';
  try {
    if (req.query.mode === 'files') {
      res.json({ mode: 'files', items: await searchSkillFiles(query, settings.githubToken) });
    } else {
      res.json({ mode: 'repos', items: await searchRepos(query, settings.githubToken) });
    }
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/chat', async (req, res) => {
  const settings = { ...loadSettings() };
  const messages = Array.isArray(req.body.messages) ? req.body.messages.slice(-40) : [];
  if (!messages.length) return res.status(400).json({ error: 'Send at least one message.' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  const emit = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);

  try {
    const result = await runAgent({ messages, settings, emit });
    emit({ type: 'done', messages: result.messages, skills: listSkills().length });
  } catch (err) {
    emit({ type: 'error', message: err.message });
  } finally {
    res.end();
  }
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () => {
  const settings = loadSettings();
  const url = `http://localhost:${port}`;
  console.log(`\n  OmniSkill Agent is running:  ${url}`);
  console.log(`  OmniRoute endpoint:          ${settings.baseUrl} (model: ${settings.model})`);
  console.log('  Close this window to stop the agent.\n');
  if (process.pkg) {
    openBrowser(url);
    ensureOmniRoute(settings, (line) => console.log(`  ${line}`));
  }
});

server.on('error', (err) => {
  console.error(`\n  Cannot start on port ${port}: ${err.message}`);
  if (process.pkg) {
    console.error('  Another copy may be running. Close it, then start this file again.');
    process.stdin.resume();
    process.stdin.once('data', () => process.exit(1));
  } else {
    process.exit(1);
  }
});

const $ = (id) => document.getElementById(id);

const state = {
  messages: [],
  controller: null,
  skills: [],
};

/* ---------------- status ---------------- */

async function loadStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    const up = data.omniroute.up;
    $('statusDot').className = 'dot ' + (up ? 'ok' : 'bad');
    $('statusText').textContent = up ? 'OmniRoute connected' : 'OmniRoute is not running';
    $('statusText').title = up ? `${data.settings.baseUrl} · ${data.skills} skills` : data.omniroute.error || '';
    $('modelBadge').textContent = data.settings.model;
  } catch {
    $('statusDot').className = 'dot bad';
    $('statusText').textContent = 'Cannot reach the local server';
  }
}

/* ---------------- skills ---------------- */

function skillHue(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function renderSkills(skills) {
  state.skills = skills;
  $('skillCount').textContent = skills.length;
  const list = $('skillList');
  list.innerHTML = '';
  if (!skills.length) {
    list.innerHTML = '<li class="none">No skills yet. Install a repo, for example anthropics/skills.</li>';
    return;
  }
  for (const skill of skills) {
    const li = document.createElement('li');
    li.className = 'skill';
    li.dataset.text = `${skill.name} ${skill.description || ''}`.toLowerCase();

    const spine = document.createElement('span');
    spine.className = 'spine';
    spine.style.setProperty('--hue', skillHue(skill.name));

    const info = document.createElement('div');
    info.className = 'skill-text';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = skill.name;
    name.title = skill.title && skill.title !== skill.name ? skill.title : skill.name;
    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = skill.description || skill.source;
    desc.title = `${skill.description}\n${skill.source} · ${skill.files} files`;
    info.append(name, desc);

    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '×';
    del.title = 'Remove skill';
    del.setAttribute('aria-label', `Remove skill ${skill.name}`);
    del.onclick = async () => {
      if (!confirm(`Remove skill "${skill.name}"?`)) return;
      const res = await fetch(`/api/skills/${encodeURIComponent(skill.name)}`, { method: 'DELETE' });
      const data = await res.json();
      renderSkills(data.skills || []);
    };

    li.append(spine, info, del);
    list.append(li);
  }
  applyFilter();
}

function applyFilter() {
  const query = ($('skillFilter')?.value || '').trim().toLowerCase();
  let shown = 0;
  for (const item of document.querySelectorAll('#skillList .skill')) {
    const hit = !query || item.dataset.text.includes(query);
    item.hidden = !hit;
    if (hit) shown += 1;
  }
  $('skillCount').textContent = query ? `${shown}/${state.skills.length}` : state.skills.length;
}

async function loadSkills() {
  const res = await fetch('/api/skills');
  renderSkills(await res.json());
}

async function installRepo(repo) {
  if (!repo) return;
  $('installMsg').className = 'hint';
  $('installMsg').textContent = `Installing ${repo}…`;
  try {
    const res = await fetch('/api/skills/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    $('installMsg').className = 'hint ok';
    $('installMsg').textContent = data.skipped
      ? `Added ${data.imported.length} of ${data.total} skills from ${data.repo}. ${data.skipped} skipped, over the limit.`
      : `Added ${data.imported.length} skill(s) from ${data.repo}.`;
    renderSkills(data.skills);
    loadStatus();
  } catch (err) {
    $('installMsg').className = 'hint err';
    $('installMsg').textContent = err.message;
  }
}

async function searchGithub(query) {
  const box = $('searchResults');
  box.innerHTML = '<p class="hint">Searching…</p>';
  try {
    const res = await fetch(`/api/github/search?q=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    box.innerHTML = '';
    if (!data.items.length) box.innerHTML = '<p class="hint">No results.</p>';
    for (const item of data.items.slice(0, 12)) {
      const btn = document.createElement('button');
      btn.className = 'result';
      btn.innerHTML = `<span>${item.full_name}</span><small>${item.stars.toLocaleString()} stars · ${(item.description || '').slice(0, 90)}</small>`;
      btn.onclick = () => installRepo(item.full_name);
      box.append(btn);
    }
  } catch (err) {
    box.innerHTML = `<p class="hint err">${err.message}</p>`;
  }
}

/* ---------------- chat ---------------- */

function addMessage(role, showLabel = true) {
  const wrap = document.createElement('div');
  wrap.className = `msg ${role}`;
  const body = document.createElement('div');
  body.className = 'body';
  if (showLabel) {
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = role === 'user' ? 'You' : 'Agent';
    wrap.append(who);
  }
  wrap.append(body);
  $('messages').append(wrap);
  $('messages').scrollTop = $('messages').scrollHeight;
  return body;
}

function addTool(name, args) {
  const el = document.createElement('div');
  el.className = 'tool running';
  el.innerHTML = `<b>${name}</b><span class="out">${escapeHtml(args || '')}</span>`;
  $('messages').append(el);
  $('messages').scrollTop = $('messages').scrollHeight;
  return el;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function setBusy(busy) {
  $('send').disabled = busy;
  $('send').hidden = busy;
  $('stop').hidden = !busy;
  $('toolBadge').className = busy ? 'busy' : '';
  $('toolBadge').textContent = busy ? 'working…' : 'idle';
}

async function send(text) {
  if (!text.trim() || state.controller) return;
  $('empty')?.remove();
  state.messages.push({ role: 'user', content: text });
  addMessage('user').textContent = text;

  let needLabel = true;
  let body = addMessage('agent', needLabel);
  needLabel = false;
  const controller = new AbortController();
  state.controller = controller;
  setBusy(true);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: state.messages }),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) throw new Error(`Server error ${res.status}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let textOut = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let event;
        try {
          event = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        if (event.type === 'delta') {
          if (!body.isConnected) {
            body = addMessage('agent', needLabel);
            needLabel = false;
          }
          textOut += event.text;
          body.textContent = textOut;
          $('messages').scrollTop = $('messages').scrollHeight;
        } else if (event.type === 'tool_start') {
          if (!textOut) {
            body.closest('.msg')?.remove();
            needLabel = true;
          }
          addTool(event.name, event.args);
        } else if (event.type === 'tool_end') {
          const tools = document.querySelectorAll('.tool.running');
          const last = tools[tools.length - 1];
          if (last) {
            last.classList.remove('running');
            const out = last.querySelector('.out');
            if (out) out.textContent = event.result;
          }
        } else if (event.type === 'done') {
          state.messages = event.messages;
          loadSkills();
          loadStatus();
        } else if (event.type === 'error') {
          const err = document.createElement('div');
          err.className = 'error-msg';
          err.textContent = event.message;
          $('messages').append(err);
        }
      }
    }
    if (!textOut) {
      if (body.isConnected) body.textContent = '(no text answer)';
    } else if (!body.isConnected) {
      body = addMessage('agent', needLabel);
      body.textContent = textOut;
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      const el = document.createElement('div');
      el.className = 'error-msg';
      el.textContent = err.message;
      $('messages').append(el);
    }
  } finally {
    state.controller = null;
    setBusy(false);
    $('input').focus();
  }
}

/* ---------------- settings ---------------- */

async function loadSettings() {
  const res = await fetch('/api/settings');
  const s = await res.json();
  $('baseUrl').value = s.baseUrl;
  $('model').value = s.model;
  $('allowShell').checked = s.allowShell;
  $('apiKey').placeholder = s.hasApiKey ? 'saved — type to replace' : 'leave empty if keyless';
  $('githubToken').placeholder = s.hasGithubToken ? 'saved — type to replace' : 'ghp_… (optional)';
}

async function saveSettings() {
  const payload = {
    baseUrl: $('baseUrl').value.trim(),
    model: $('model').value.trim() || 'auto',
    allowShell: $('allowShell').checked,
  };
  if ($('apiKey').value.trim()) payload.apiKey = $('apiKey').value.trim();
  if ($('githubToken').value.trim()) payload.githubToken = $('githubToken').value.trim();
  const res = await fetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const s = await res.json();
  $('apiKey').value = '';
  $('githubToken').value = '';
  $('settingsMsg').className = 'hint ok';
  $('settingsMsg').textContent = 'Saved.';
  $('modelBadge').textContent = s.model;
  loadStatus();
}

/* ---------------- wiring ---------------- */

const input = $('input');
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 180) + 'px';
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const text = input.value;
    input.value = '';
    input.style.height = 'auto';
    send(text);
  }
});

$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = '';
  input.style.height = 'auto';
  send(text);
});
$('stop').addEventListener('click', () => state.controller?.abort());
$('installForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const repo = $('repoInput').value.trim();
  $('repoInput').value = '';
  installRepo(repo);
});
$('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  searchGithub($('searchInput').value.trim());
});
$('saveSettings').addEventListener('click', saveSettings);
$('refreshSkills').addEventListener('click', loadSkills);
$('skillFilter').addEventListener('input', applyFilter);
for (const chip of document.querySelectorAll('.chips button')) {
  chip.addEventListener('click', () => send(chip.dataset.prompt));
}

loadStatus();
loadSettings();
loadSkills();
setInterval(loadStatus, 20000);

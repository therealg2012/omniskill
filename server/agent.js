/** Agent loop: model + tools + installed skills. */
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { streamChat } from './omniroute.js';
import { WORKSPACE_DIR, safeJoin } from './paths.js';
import { listSkills, getSkill, readSkillFile, listSkillFiles, installFromRepo } from './skills.js';
import { searchRepos, searchSkillFiles } from './github.js';

const execAsync = promisify(exec);
const LIMIT = 12000;

const cut = (value) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return text.length > LIMIT ? text.slice(0, LIMIT) + '\n...[cut]' : text;
};

function buildTools(allowShell) {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'list_skills',
        description: 'List the skills installed on this computer.',
        parameters: { type: 'object', properties: {} },
      },
    },
    {
      type: 'function',
      function: {
        name: 'use_skill',
        description: 'Load the full instructions of a skill, plus its file list. Always do this before you follow a skill.',
        parameters: {
          type: 'object',
          properties: { name: { type: 'string', description: 'Skill folder name from list_skills.' } },
          required: ['name'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_skill_file',
        description: 'Read one file inside an installed skill (scripts, references, assets).',
        parameters: {
          type: 'object',
          properties: { name: { type: 'string' }, path: { type: 'string' } },
          required: ['name', 'path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_github_skills',
        description: 'Search GitHub for skill repositories, or for single SKILL.md files when a GitHub token is set.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            mode: { type: 'string', enum: ['repos', 'files'], description: 'repos is the default.' },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'install_github_skill',
        description: 'Download a GitHub repo and install every SKILL.md skill in it.',
        parameters: {
          type: 'object',
          properties: { repo: { type: 'string', description: 'owner/repo' }, branch: { type: 'string' } },
          required: ['repo'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'list_files',
        description: 'List files in the agent workspace folder.',
        parameters: { type: 'object', properties: { path: { type: 'string' } } },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read a text file from the agent workspace folder.',
        parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'write_file',
        description: 'Write a text file in the agent workspace folder.',
        parameters: {
          type: 'object',
          properties: { path: { type: 'string' }, content: { type: 'string' } },
          required: ['path', 'content'],
        },
      },
    },
  ];
  if (allowShell) {
    tools.push({
      type: 'function',
      function: {
        name: 'run_command',
        description: 'Run a shell command in the agent workspace folder. Shell access is enabled in Settings.',
        parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
      },
    });
  }
  return tools;
}

async function runTool(call, settings) {
  const name = call.function.name;
  let args = {};
  try {
    args = JSON.parse(call.function.arguments || '{}');
  } catch {
    throw new Error('The tool arguments were not valid JSON.');
  }

  switch (name) {
    case 'list_skills': {
      const skills = listSkills();
      if (!skills.length) return 'No skills installed. Use install_github_skill with a repo such as anthropics/skills.';
      return cut(skills.map((s) => `- ${s.name}: ${s.title} — ${s.description}`).join('\n'));
    }
    case 'use_skill': {
      const skill = getSkill(args.name);
      if (!skill) throw new Error(`Skill "${args.name}" is not installed.`);
      const files = listSkillFiles(skill.name);
      return cut(`Skill: ${skill.meta.title} (${skill.name})\nFiles:\n${files.join('\n')}\n\n${skill.text}`);
    }
    case 'read_skill_file':
      return cut(readSkillFile(args.name, args.path));
    case 'search_github_skills': {
      if (args.mode === 'files') {
        const rows = await searchSkillFiles(args.query, settings.githubToken);
        return cut(rows.map((r) => `${r.full_name}  ${r.path}  (${r.stars} stars)\n${r.url}`).join('\n\n'));
      }
      const rows = await searchRepos(args.query, settings.githubToken);
      return cut(rows.map((r) => `${r.full_name} (${r.stars} stars): ${r.description || ''}`).join('\n'));
    }
    case 'install_github_skill': {
      const result = await installFromRepo(args.repo, { branch: args.branch, token: settings.githubToken });
      return `Installed ${result.imported.length} skill(s) from ${result.repo}: ${result.imported.join(', ')}`;
    }
    case 'list_files': {
      const dir = safeJoin(WORKSPACE_DIR, args.path || '.');
      if (!dir) throw new Error('Path outside the workspace.');
      if (!fs.existsSync(dir)) return 'Folder does not exist.';
      return cut(
        fs
          .readdirSync(dir, { withFileTypes: true })
          .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
          .join('\n') || '(empty)',
      );
    }
    case 'read_file': {
      const file = safeJoin(WORKSPACE_DIR, args.path);
      if (!file || !fs.existsSync(file)) throw new Error('File not found in the workspace.');
      return cut(fs.readFileSync(file, 'utf8'));
    }
    case 'write_file': {
      const file = safeJoin(WORKSPACE_DIR, args.path);
      if (!file) throw new Error('Path outside the workspace.');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, String(args.content ?? ''));
      return `Wrote ${args.path} (${String(args.content ?? '').length} characters).`;
    }
    case 'run_command': {
      if (!settings.allowShell) throw new Error('Shell access is off. Turn it on in Settings.');
      const { stdout, stderr } = await execAsync(String(args.command), {
        cwd: WORKSPACE_DIR,
        timeout: 60000,
        maxBuffer: 2 * 1024 * 1024,
        shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/bash',
      });
      return cut(`exit 0\n${stdout}\n${stderr}`.trim());
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

function systemPrompt(settings) {
  const skills = listSkills();
  const list = skills.length
    ? skills.map((s) => `- ${s.name}: ${s.description || s.title}`).join('\n')
    : '(none installed yet)';
  return [
    'You are a local AI agent that runs on the user computer.',
    'You have tools for files, installed skills and GitHub skill installs.',
    '',
    'Rules:',
    '- Call use_skill before you follow any skill, then do what the skill says.',
    '- Keep answers short and concrete. Use the user language.',
    '- Files you write go in the workspace folder. Never say a step is done unless a tool confirmed it.',
    '',
    `Installed skills (${skills.length}):`,
    list,
    '',
    `Shell access is ${settings.allowShell ? 'ON' : 'off'}.`,
  ].join('\n');
}

/**
 * Run the agent. Emits events with emit(event).
 * Chat history is kept by the caller.
 */
export async function runAgent({ messages, settings, emit }) {
  const tools = buildTools(settings.allowShell);
  const history = [{ role: 'system', content: systemPrompt(settings) }, ...messages];
  const maxRounds = Math.min(Math.max(Number(settings.maxRounds) || 8, 1), 20);

  for (let round = 0; round < maxRounds; round++) {
    const { content, toolCalls } = await streamChat({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      temperature: settings.temperature,
      messages: history,
      tools,
      onDelta: (text) => emit({ type: 'delta', text }),
    });

    if (!toolCalls.length) return { content, messages: history.slice(1) };

    history.push({ role: 'assistant', content: content || null, tool_calls: toolCalls });
    for (const call of toolCalls) {
      const name = call.function.name;
      emit({ type: 'tool_start', name, args: call.function.arguments });
      let result;
      try {
        result = await runTool(call, settings);
      } catch (err) {
        result = `Error: ${err.message}`;
      }
      emit({ type: 'tool_end', name, result: String(result).slice(0, 400) });
      history.push({ role: 'tool', tool_call_id: call.id, content: String(result) });
    }
    if (round === maxRounds - 1) {
      emit({ type: 'delta', text: '\n\n(stopped: round limit reached)' });
    }
  }
  return { content: '', messages: history.slice(1) };
}

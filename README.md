# OmniSkill Agent

A local AI agent for your PC. It uses **OmniRoute** for the models and **GitHub skills** for the abilities to do work.

- One local chat page: `http://localhost:3000`
- Models come from OmniRoute: `http://localhost:20128/v1`, model `auto`
- Skills are folders with a `SKILL.md` file. Install any GitHub repo that has one.
- The agent can read and write files in `workspace/`. Shell commands are off until you turn them on.

## Windows: the .exe file

`dist/OmniSkill.exe` is the whole app in one file. It has its own copy of the chat page and the starter skill.

1. Install **Node.js 20 or newer** once from https://nodejs.org. OmniRoute needs it.
2. Double-click `OmniSkill.exe`. It starts the app, opens http://localhost:3000 and starts OmniRoute in its own window when OmniRoute is not running.
3. The first OmniRoute start can take a minute, because npm downloads it. The app waits and shows a green dot when OmniRoute answers.
4. The .exe makes `skills/`, `data/` and `workspace/` in its own folder. Keep the .exe in a folder you can write to, for example not `C:\Program Files`.
5. Close the black window to stop the agent. Close the OmniRoute window to stop the gateway.

If Node.js is missing, the .exe says so and opens the Node.js download page.

To build the .exe again after a code change:

```bash
npm install
npm run build:exe
```

It writes `dist/OmniSkill.exe` (about 57 MB). Use `npm run build:exe:test` to make a Linux file with the same code, for a check without Windows.

## Install from the source

1. Install **Node.js 20 or newer** from https://nodejs.org
2. Start OmniRoute:
   ```bash
   npm i -g omniroute
   omniroute
   ```
   The dashboard opens at http://localhost:20128. Connect at least one provider there. A free keyless provider is enough to start.
3. Open this folder and start the agent:
   - Windows: double-click `start.bat`
   - macOS / Linux: `chmod +x start.sh && ./start.sh`
4. Open http://localhost:3000

If OmniRoute is not on the default address, set it in **Settings** on the page, or copy `.env.example` to `.env` and edit it.

## Skills

A skill is a folder with a `SKILL.md` file at its root:

```
skills/web-research/SKILL.md
```

The front matter gives the name and description. The body tells the agent how to do the task.

Install more from GitHub:

- Type `owner/repo` in **Install from GitHub**, or
- Press **Find** to search GitHub by stars, then click a result.

The app downloads the repo zip, finds every `SKILL.md` inside, and copies each skill folder into `skills/`. A repo with 40 skills adds 40 skills in one step.

### About the 500,000 number

There is no single list of 500,000 skills. GitHub has hundreds of thousands of `SKILL.md` files spread over many public repos. To reach them:

1. Add a **GitHub token** in Settings. Make one at https://github.com/settings/tokens (classic, no scopes needed is not enough for code search — use a fine-grained token with repository read, or a classic token with `public_repo`).
2. Search in `files` mode: ask the agent *"search GitHub skill files for PDF"*, or call the API:
   ```
   http://localhost:3000/api/github/search?mode=files&q=pdf
   ```
   That search uses `filename:SKILL.md` and returns real files from all of GitHub. Click one, and its repo installs.

Without a token, search uses the repo search and is limited to 60 requests an hour.

## Tools the agent has

| Tool | What it does |
| --- | --- |
| `list_skills` | Lists installed skills |
| `use_skill` | Loads a skill's full instructions and file list |
| `read_skill_file` | Reads a script or reference inside a skill |
| `search_github_skills` | Searches GitHub for skill repos or `SKILL.md` files |
| `install_github_skill` | Installs every skill in a repo |
| `list_files`, `read_file`, `write_file` | Works inside `workspace/` only |
| `run_command` | Shell in `workspace/`. Off by default. Turn on in Settings. |

## Files

```
server/       the app: chat, agent loop, skills, GitHub
public/       the chat page
skills/       installed skills
workspace/    files the agent writes
data/         settings.json
start.bat     Windows launcher
start.sh      macOS / Linux launcher
scripts/build-exe.js  makes dist/OmniSkill.exe
dist/         the built .exe
```

## Problems

- **"Cannot reach OmniRoute"**: run `omniroute` in a terminal. Check the address in Settings.
- **401 or 403 from OmniRoute**: create a key in the OmniRoute dashboard, then paste it in Settings.
- **GitHub 403 / rate limit**: add a GitHub token in Settings.
- **The skill folder is empty after install**: the repo has no `SKILL.md`. Ask the agent to search for a real skill repo instead.

#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node.js 20 or newer from https://nodejs.org"
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm install --no-audit --no-fund
fi

if ! curl -sf --max-time 3 http://localhost:20128/v1/models >/dev/null 2>&1; then
  echo "OmniRoute is not running. Starting it in the background..."
  nohup npx -y omniroute > data/omniroute.log 2>&1 &
  sleep 8
fi

echo "OmniSkill Agent: http://localhost:3000"
node server/index.js

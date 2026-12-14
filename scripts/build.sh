#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist/server dist/.openai
cp .openai/hosting.json dist/.openai/hosting.json
cp -R drizzle dist/drizzle
node scripts/build-worker.mjs

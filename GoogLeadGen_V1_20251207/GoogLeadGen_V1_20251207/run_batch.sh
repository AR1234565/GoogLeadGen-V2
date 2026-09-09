#!/usr/bin/env bash
# PM2 entrypoint for Google Lead Generation batch runner
set -euo pipefail
cd "$(dirname "$0")"

# Default max results per keyword (blank = 100)
export DISPLAY="${DISPLAY:-:0}"
printf '\n' | exec node batch_runner.js

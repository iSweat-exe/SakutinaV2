#!/usr/bin/env bash
# Prints which parts of the repo a change touches, one `area=true|false` line each (also appended to $GITHUB_OUTPUT).
# Usage: changed-areas.sh <base> <head>
# With an unreadable base (first push, rewritten history) every area is reported as touched: when in doubt, verify.
set -euo pipefail

base="${1:-}"
head="${2:-HEAD}"

if [[ -z "$base" || "$base" =~ ^0+$ ]] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  files="__everything__"
else
  files="$(git diff --name-only "$base...$head" 2>/dev/null || echo __everything__)"
fi

# Editing the workflow or this script re-runs everything.
touches() {
  [[ "$files" == "__everything__" ]] && return 0
  grep -Eq "^(\.github/(workflows/ci\.yml|scripts/changed-areas\.sh)|$1)" <<<"$files"
}

emit() {
  if touches "$2"; then result=true; else result=false; fi
  echo "$1=$result"
  [[ -n "${GITHUB_OUTPUT:-}" ]] && echo "$1=$result" >>"$GITHUB_OUTPUT"
  return 0
}

shared='package\.json$|bun\.lock$|tsconfig[^/]*\.json$'

emit native "packages/native/"
emit bot "(apps/bot/|packages/|index\.ts$|$shared)"
emit docker "(Dockerfile$|\.dockerignore$|apps/bot/|apps/activity/|packages/activity-protocol/|packages/config/|packages/embed-design/|packages/native/|index\.ts$|package\.json$|bun\.lock$)"
# The panel imports packages/embed-design (the editor shares the design format with the bot).
emit panel "(apps/panel/|packages/embed-design/|$shared)"
emit activity "(apps/activity/|packages/activity-protocol/|$shared)"
# docs/inventory.md is generated from the bot, the panel and the docs.
emit tools "(tools/|apps/|docs/|$shared)"

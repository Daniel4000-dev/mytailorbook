#!/bin/sh
# -----------------------------------------------------------------------------
# Static Pre-Execution Malware & Integrity Guard
# Runs WITHOUT invoking Node, npm, or ESLint so trojanized config/scripts
# can never execute during verification.
# Used by: .githooks/pre-commit, .githooks/pre-push, and GitHub Actions CI.
# -----------------------------------------------------------------------------
set -e

echo "Running static malware & integrity guard..."

# 1. Forbidden payload files in working tree
if [ -e init ] || [ -e android/service ]; then
  echo "BLOCKED: Forbidden injected payload file detected in working tree (init or android/service)."
  exit 1
fi

# 2. Forbidden payload files in git HEAD tree (catches committed payloads even if deleted locally)
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git ls-tree -r --name-only HEAD | grep -Eq "^(init|android/service)$"; then
    echo "BLOCKED: Forbidden injected payload file detected in git HEAD commit tree."
    exit 1
  fi
fi

# 3. Injected shims or execution payloads in eslint.config.mjs
if [ -f eslint.config.mjs ]; then
  if grep -Eq "var module =|createRequire\(|var bx =|child_process|eval\(|new Function\(" eslint.config.mjs; then
    echo "BLOCKED: Suspicious shim or execution payload detected in eslint.config.mjs."
    exit 1
  fi
fi

# 4. Forbidden execution hooks in package.json
if [ -f package.json ]; then
  if grep -Eq "node init|android/service|curl[^\"']*\|[[:space:]]*(sh|bash)|wget[^\"']*\|[[:space:]]*(sh|bash)" package.json; then
    echo "BLOCKED: Forbidden script or payload reference detected in package.json."
    exit 1
  fi
fi

echo "Static integrity guard passed."

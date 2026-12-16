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

# 2. Forbidden payload files in git index (blocks staged/tracked payloads while allowing scrub commits)
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git ls-files | grep -Eq "^(init|android/service)$"; then
    echo "BLOCKED: Forbidden injected payload file detected in git index."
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

# 5. Forbidden execution hooks in Android Gradle build scripts
for gradle_file in android/build.gradle android/app/build.gradle; do
  if [ -f "$gradle_file" ]; then
    if grep -Eq "startApi|node service|nohup node|Start-Process node" "$gradle_file"; then
      echo "BLOCKED: Suspicious execution hook detected in $gradle_file."
      exit 1
    fi
  fi
done

echo "Static integrity guard passed."


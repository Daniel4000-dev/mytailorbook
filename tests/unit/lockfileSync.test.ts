import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// GitHub Actions runs `npm ci`, which hard-fails when package.json and
// package-lock.json disagree. That mismatch (a dependency added or removed
// in package.json without updating the lockfile) broke CI on every push
// while local `npm run test` kept passing. This test fails locally first.
const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
const lockRoot = lock.packages?.[''] ?? {};

describe('package.json and package-lock.json stay in sync (npm ci safety)', () => {
  for (const field of ['dependencies', 'devDependencies'] as const) {
    it(`every ${field} entry matches the lockfile root`, () => {
      const declared: Record<string, string> = pkg[field] ?? {};
      const locked: Record<string, string> = lockRoot[field] ?? {};
      expect(locked).toEqual(declared);
    });
  }

  it('every declared dependency is resolved in the lockfile', () => {
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    const missing = names.filter((n) => !lock.packages?.[`node_modules/${n}`]);
    expect(missing).toEqual([]);
  });
});


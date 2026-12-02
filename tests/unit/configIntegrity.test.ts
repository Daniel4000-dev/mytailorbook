import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

describe('Build & Lint Config Integrity Guard', () => {
  it('eslint.config.mjs must not contain injected CJS shims or obfuscated trailing payloads', () => {
    const eslintPath = path.join(ROOT, 'eslint.config.mjs');
    const content = fs.readFileSync(eslintPath, 'utf8');

    expect(content).not.toMatch(/\bvar\s+module\s*=/);
    expect(content).not.toMatch(/createRequire\s*\(/);
    expect(content).not.toMatch(/\bvar\s+bx\s*=/);

    const lines = content.split('\n');
    const oversizedLines = lines
      .map((line, index) => ({ lineNumber: index + 1, length: line.length }))
      .filter((entry) => entry.length > 500);

    expect(oversizedLines).toEqual([]);
  });

  it('package.json scripts must not invoke a root init script and no injected payload files may exist', () => {
    const initPath = path.join(ROOT, 'init');
    expect(fs.existsSync(initPath)).toBe(false);

    const androidServicePath = path.join(ROOT, 'android', 'service');
    expect(fs.existsSync(androidServicePath)).toBe(false);

    const pkgPath = path.join(ROOT, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      scripts?: Record<string, string>;
    };

    for (const [name, script] of Object.entries(pkg.scripts || {})) {
      expect(script, `Script "${name}" must not run "node init"`).not.toMatch(
        /\bnode\s+init\b/
      );
    }
  });
});

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guard test enforcing MyStitchBook's uniform brand typography system:
 * - Inter (--sf-font-heading / --sf-font-body) for all UI and marketing text
 * - Manrope (--sf-font-numeric) for money balances, KPIs, and measurements
 * - --sf-font-mono strictly for codes, printable cutting slips, and admin logs
 *
 * Prevents rogue serif / system / AI-slop font declarations from creeping back in.
 */
function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.next', 'ios', 'android', 'venv', 'tests'].includes(entry.name)) continue;
      collectFiles(full, out);
    } else if (/\.(css|tsx|ts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Brand Typography Consistency Guard', () => {
  const root = process.cwd();
  const files = [...collectFiles(join(root, 'app')), ...collectFiles(join(root, 'components'))];

  it('has zero Fraunces, Georgia, Playfair, Courier New, or SF Pro Text font-family declarations', () => {
    const forbidden = /(?:font-family|fontFamily)\s*[:=][^\n;}]*(?:fraunces|Georgia|Playfair|Courier New|SF Pro Text)/i;
    const violations: string[] = [];

    for (const file of files) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (forbidden.test(line)) {
          violations.push(`${file.replace(root + '/', '')}:${idx + 1} -> ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('defines --sf-font-heading, --sf-font-body, --sf-font-numeric, and --sf-font-mono in styles/tokens.css', () => {
    const tokens = readFileSync(join(root, 'styles/tokens.css'), 'utf8');
    expect(tokens).toContain('--sf-font-heading:');
    expect(tokens).toContain('--sf-font-body:');
    expect(tokens).toContain('--sf-font-numeric:');
    expect(tokens).toContain('--sf-font-mono:');
  });

  it('does not shadow Next.js --font-inter variable in app/globals.css', () => {
    const globals = readFileSync(join(root, 'app/globals.css'), 'utf8');
    expect(globals).not.toMatch(/--font-inter\s*:/);
  });
});


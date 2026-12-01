import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guard test preventing Next.js HTML document reload loops in the Service Worker.
 * Serving HTML documents via StaleWhileRevalidate or CacheFirst after a Vercel deploy
 * serves stale Next.js chunk hashes & Server Action IDs, forcing continuous reloads.
 */
describe('Service Worker HTML Document Caching Safety', () => {
  const swSource = readFileSync(join(process.cwd(), 'app/sw.ts'), 'utf8');

  it('uses NetworkFirst (never StaleWhileRevalidate or CacheFirst) for HTML document routes', () => {
    const docMatcherIdx = swSource.indexOf("request.destination !== 'document'");
    expect(docMatcherIdx).toBeGreaterThan(-1);

    const docBlock = swSource.slice(docMatcherIdx, docMatcherIdx + 900);
    expect(docBlock).toContain('new NetworkFirst(');
    expect(docBlock).not.toContain('new StaleWhileRevalidate(');
    expect(docBlock).not.toContain('new CacheFirst(');
  });

  it('purges the legacy app-shell-documents cache on activate', () => {
    expect(swSource).toContain("caches.delete('app-shell-documents')");
  });
});


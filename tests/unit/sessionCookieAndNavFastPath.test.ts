import { describe, it, expect, vi } from 'vitest';
import { parseSupabaseSessionCookie } from '@/lib/auth/sessionCookie';
import { clearUserLocalCaches } from '@/contexts/AuthContext';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

describe('parseSupabaseSessionCookie (proxy.ts fast-path)', () => {
  it('parses chunked base64-prefixed @supabase/ssr cookies (Rich state)', () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const jwt = makeFakeJwt({ exp, sub: 'user-rich-1' });
    const encoded = 'base64-' + Buffer.from(JSON.stringify({ access_token: jwt })).toString('base64url');
    const mid = Math.floor(encoded.length / 2);

    const parsed = parseSupabaseSessionCookie([
      { name: 'sb-atmtzcimmdzfzkixiiyl-auth-token.1', value: encoded.slice(mid) },
      { name: 'sb-atmtzcimmdzfzkixiiyl-auth-token.0', value: encoded.slice(0, mid) },
    ]);

    expect(parsed).toEqual({ exp, userId: 'user-rich-1' });
  });

  it('parses plain JSON cookie and returns null when no Supabase cookie is present (Sparse state)', () => {
    const exp = Math.floor(Date.now() / 1000) + 1800;
    const parsed = parseSupabaseSessionCookie([
      { name: 'sb-proj-auth-token', value: JSON.stringify({ expires_at: exp, user: { id: 'u-2' } }) },
    ]);
    expect(parsed).toEqual({ exp, userId: 'u-2' });

    expect(parseSupabaseSessionCookie([{ name: 'theme', value: 'dark' }])).toBeNull();
  });

  it('returns null gracefully on corrupted or unparseable cookie values (Edge-Case state)', () => {
    expect(
      parseSupabaseSessionCookie([{ name: 'sb-proj-auth-token', value: 'base64-!!!not-valid!!!' }])
    ).toBeNull();
    expect(
      parseSupabaseSessionCookie([{ name: 'sb-proj-auth-token', value: '{broken json' }])
    ).toBeNull();
  });
});

describe('clearUserLocalCaches (cross-account isolation)', () => {
  it('removes cached user, SWR cache, order draft, offline outbox, and SW RSC cache without touching theme', () => {
    localStorage.setItem('msb_cached_user_v1', '{"uid":"u1","shopId":"s1"}');
    localStorage.setItem('mtb-swr-cache', '{"orders":[]}');
    localStorage.setItem('mtb_new_order_draft', '{"customer":"A"}');
    localStorage.setItem('mtb-offline-outbox', '[{"id":"1"}]');
    localStorage.setItem('theme', 'dark');

    const deleteMock = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: { delete: deleteMock },
    });

    clearUserLocalCaches();

    expect(localStorage.getItem('msb_cached_user_v1')).toBeNull();
    expect(localStorage.getItem('mtb-swr-cache')).toBeNull();
    expect(localStorage.getItem('mtb_new_order_draft')).toBeNull();
    expect(localStorage.getItem('mtb-offline-outbox')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(deleteMock).toHaveBeenCalledWith('app-rsc-payloads-v1');
  });
});


export interface CookieLike {
  name: string;
  value: string;
}

export interface ParsedSessionCookie {
  exp: number;
  userId?: string;
}

function decodeBase64UrlToUtf8(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

function parseJwtPayload(jwt: string): { exp?: number; sub?: string } | null {
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(decodeBase64UrlToUtf8(parts[1])) as { exp?: number; sub?: string };
  } catch {
    return null;
  }
}

/**
 * Extracts `exp` (Unix seconds) from the `@supabase/ssr` auth cookie(s)
 * (`sb-<ref>-auth-token` or chunked `.0`, `.1`, ...) in <1ms without a network
 * round-trip. Used by `proxy.ts` to fast-path prefetches and in-app RSC
 * navigations while keeping full `supabase.auth.getUser()` verification on
 * initial document loads, expiring sessions, and all Server Actions / RLS.
 */
export function parseSupabaseSessionCookie(cookies: CookieLike[]): ParsedSessionCookie | null {
  const authCookies = cookies.filter(
    (c) => c.name.startsWith('sb-') && c.name.includes('-auth-token')
  );
  if (authCookies.length === 0) return null;

  // Group by base cookie name (strip trailing `.0`, `.1`, ...)
  const groups = new Map<string, { index: number; value: string }[]>();
  for (const c of authCookies) {
    const match = c.name.match(/^(sb-[^.]+-auth-token)(?:\.(\d+))?$/);
    if (!match) continue;
    const base = match[1];
    const index = match[2] ? parseInt(match[2], 10) : 0;
    const list = groups.get(base) ?? [];
    list.push({ index, value: c.value });
    groups.set(base, list);
  }

  for (const chunks of groups.values()) {
    chunks.sort((a, b) => a.index - b.index);
    let combined = chunks.map((c) => c.value).join('');
    if (!combined) continue;

    try {
      if (combined.startsWith('base64-')) {
        combined = decodeBase64UrlToUtf8(combined.slice('base64-'.length));
      } else if (combined.startsWith('%7B') || combined.startsWith('%5B')) {
        combined = decodeURIComponent(combined);
      }

      const parsed = JSON.parse(combined) as
        | { access_token?: string; expires_at?: number; user?: { id?: string } }
        | [string, ...unknown[]];

      if (Array.isArray(parsed) && typeof parsed[0] === 'string') {
        const payload = parseJwtPayload(parsed[0]);
        if (typeof payload?.exp === 'number') {
          return { exp: payload.exp, userId: payload.sub };
        }
      } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (typeof parsed.access_token === 'string') {
          const payload = parseJwtPayload(parsed.access_token);
          const exp =
            typeof payload?.exp === 'number'
              ? payload.exp
              : typeof parsed.expires_at === 'number'
              ? parsed.expires_at
              : null;
          if (exp !== null) {
            return { exp, userId: payload?.sub || parsed.user?.id };
          }
        } else if (typeof parsed.expires_at === 'number') {
          return { exp: parsed.expires_at, userId: parsed.user?.id };
        }
      }
    } catch {
      // Malformed cookie — fall back to full Supabase verification
    }
  }

  return null;
}

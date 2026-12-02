/**
 * Single-flight PWA Navigation Guard.
 *
 * Ensures that tapping a route link registers strictly ONE in-flight navigation
 * request. Rapid double-taps, duplicate touch/pointer events, or re-tapping the
 * active route are suppressed so stale delayed navigations can never fire after
 * the user lands on a page and begins interacting with it.
 */

const NAVIGATION_LOCK_MS = 2500;

interface PendingNavigation {
  href: string;
  startedAt: number;
}

let pendingNav: PendingNavigation | null = null;

export function normalizeInternalHref(href: string): string {
  try {
    const parsed = new URL(href, 'http://localhost');
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return href.split('#')[0] || '/';
  }
}

export function isSameActiveRoute(targetHref: string, currentPathname: string, currentSearch = ''): boolean {
  const normalizedTarget = normalizeInternalHref(targetHref);
  const current = `${currentPathname}${currentSearch}`;
  return normalizedTarget === current;
}

/**
 * Checks whether a navigation to `targetHref` should be allowed.
 * Returns `false` if:
 *  - `targetHref` is already the active route, OR
 *  - a navigation to `targetHref` is already in-flight (within the lock window).
 * Otherwise registers `targetHref` as the single in-flight navigation and returns `true`.
 */
export function claimSingleFlightNavigation(
  targetHref: string,
  currentPathname: string,
  currentSearch = '',
  now = Date.now()
): boolean {
  const normalized = normalizeInternalHref(targetHref);

  if (isSameActiveRoute(normalized, currentPathname, currentSearch)) {
    return false;
  }

  if (pendingNav && now - pendingNav.startedAt < NAVIGATION_LOCK_MS) {
    if (pendingNav.href === normalized) {
      return false;
    }
  }

  pendingNav = { href: normalized, startedAt: now };
  return true;
}

export function clearPendingNavigation(): void {
  pendingNav = null;
}

export function getPendingNavigation(): PendingNavigation | null {
  return pendingNav;
}

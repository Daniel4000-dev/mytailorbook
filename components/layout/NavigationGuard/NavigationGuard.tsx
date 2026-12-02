'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  claimSingleFlightNavigation,
  clearPendingNavigation,
} from '@/lib/navigationGuard';

/**
 * Global capture-phase single-flight guard for internal Next.js <Link> clicks.
 *
 * Prevents duplicate navigation requests when users double-tap or tap links on
 * slow mobile PWA connections, and clears immediately when `pathname` commits
 * so subsequent user actions on the destination page are never delayed or displaced.
 */
export default function NavigationGuard() {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
    clearPendingNavigation();
  }, [pathname]);

  useEffect(() => {
    const handleCaptureClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      // Ignore external links, downloads, target="_blank", or hash-only jumps
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }

      if (url.origin !== window.location.origin) return;

      // Allow same-page hash navigation
      if (url.pathname === pathnameRef.current && url.search === window.location.search && url.hash) {
        return;
      }

      const allowed = claimSingleFlightNavigation(
        `${url.pathname}${url.search}`,
        pathnameRef.current,
        window.location.search
      );

      if (!allowed) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener('click', handleCaptureClick, true);
    return () => {
      document.removeEventListener('click', handleCaptureClick, true);
    };
  }, []);

  return null;
}

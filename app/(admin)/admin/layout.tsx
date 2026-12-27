import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { requireAdmin } from '@/lib/admin/requireAdmin';
import AdminShellClient from './AdminShellClient';

// Root layout already defaults every page to noindex — this is just
// explicit belt-and-suspenders for a route that must never be crawlable,
// on top of the SEARCH_DISALLOW entry in lib/routes.ts.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  let xpPluggedIn = false;
  try {
    const cookieStore = await cookies();
    const c = cookieStore.get('mtb_xp_plugged_in')?.value;
    if (c !== undefined) {
      xpPluggedIn = c === '1';
    }
  } catch {
    // fallback
  }

  return (
    <AdminShellClient
      adminName={admin.name || 'Platform Admin'}
      adminEmail={admin.email || ''}
      xpPluggedIn={xpPluggedIn}
      envLabel={process.env.NODE_ENV === 'production' ? 'LIVE' : 'DEV / STAGING'}
    >
      {children}
    </AdminShellClient>
  );
}

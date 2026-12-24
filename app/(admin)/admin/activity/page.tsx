import { getAdminAuditLog, getDeletedAccounts } from '@/lib/admin/queries';
import ActivityClient from './ActivityClient';

export default async function AdminActivityPage() {
  const [entries, deletedAccounts] = await Promise.all([
    getAdminAuditLog(150),
    getDeletedAccounts(50),
  ]);

  return <ActivityClient initialEntries={entries} deletedAccounts={deletedAccounts} />;
}

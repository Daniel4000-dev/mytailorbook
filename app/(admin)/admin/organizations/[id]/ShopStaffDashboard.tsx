'use client';

import { useMemo, useState, useTransition } from 'react';
import { useToast } from '@/contexts/ToastContext';
import Symbol from '@/components/ui/Symbol/Symbol';
import type { OrganizationTeamMember, ShopStaffActivityItem } from '@/lib/admin/queries';
import {
  updateStaffMemberRoleAction,
  toggleStaffMemberActiveAction,
  resetMemberPasswordAction,
  forceSignOutMemberAction,
} from './actions';
import styles from './ShopStaffDashboard.module.css';

interface ShopBranchRef {
  id: string;
  name: string;
}

interface ShopStaffDashboardProps {
  orgId: string;
  orgName: string;
  branches: ShopBranchRef[];
  team: OrganizationTeamMember[];
  shopActivity: ShopStaffActivityItem[];
}

const ROLE_OPTIONS = [
  'Owner',
  'BranchManager',
  'Accountant',
  'Cutter',
  'Machinist',
  'Finisher',
  'Staff',
];

const CATEGORY_OPTIONS: { key: 'all' | ShopStaffActivityItem['category']; label: string }[] = [
  { key: 'all', label: 'All Activity' },
  { key: 'order', label: 'Orders' },
  { key: 'payment', label: 'Payments' },
  { key: 'measurement', label: 'Measurements' },
  { key: 'ai', label: 'AI Captures' },
  { key: 'expense', label: 'Expenses' },
  { key: 'team', label: 'Team & Security' },
];

function formatDateTime(iso: string | null) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-NG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ShopStaffDashboard({
  orgId,
  orgName,
  branches,
  team,
  shopActivity,
}: ShopStaffDashboardProps) {
  const { showToast } = useToast();
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | ShopStaffActivityItem['category']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isPending, startTransition] = useTransition();
  const [banner, setBannerState] = useState<{
    type: 'success' | 'error';
    text: string;
    recoveryLink?: string;
  } | null>(null);
  const setBanner = (
    next: { type: 'success' | 'error'; text: string; recoveryLink?: string } | null
  ) => {
    setBannerState(next);
    if (next) {
      showToast(next.text, next.type);
    }
  };
  const [copiedLink, setCopiedLink] = useState(false);

  const branchNameById = useMemo(
    () => new Map(branches.map((b) => [b.id, b.name])),
    [branches]
  );

  const activeStaffCount = useMemo(
    () => team.filter((m) => m.active && m.role !== 'Owner' && m.role !== 'OrgAdmin').length,
    [team]
  );

  const onlineNowCount = useMemo(
    () => team.filter((m) => m.isOnlineNow).length,
    [team]
  );

  const filteredActivity = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shopActivity.filter((item) => {
      if (selectedMemberId !== 'all' && item.actorId !== selectedMemberId) {
        return false;
      }
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (q) {
        const hay = `${item.actorName} ${item.actionLabel} ${item.details || ''} ${item.shopName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [shopActivity, selectedMemberId, selectedCategory, searchQuery]);

  const selectedMember = useMemo(
    () => team.find((m) => m.id === selectedMemberId) || null,
    [team, selectedMemberId]
  );

  function handleRoleChange(member: OrganizationTeamMember, newRole: string) {
    if (isPending || newRole === member.role) return;
    setBanner(null);
    startTransition(async () => {
      const res = await updateStaffMemberRoleAction({
        orgId,
        memberId: member.id,
        memberName: member.name || member.email || 'Staff Member',
        newRole,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Role updated.' : res.error || 'Failed to update role.',
      });
    });
  }

  function handleToggleActive(member: OrganizationTeamMember) {
    if (isPending) return;
    const nextActive = !member.active;
    const actionWord = nextActive ? 'reactivate' : 'suspend';
    if (!window.confirm(`Are you sure you want to ${actionWord} ${member.name || member.email || 'this account'}?`)) {
      return;
    }
    setBanner(null);
    startTransition(async () => {
      const res = await toggleStaffMemberActiveAction({
        orgId,
        memberId: member.id,
        memberName: member.name || member.email || 'Staff Member',
        active: nextActive,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Status updated.' : res.error || 'Failed to update status.',
      });
    });
  }

  function handleResetPassword(member: OrganizationTeamMember) {
    if (isPending || !member.email) return;
    setBanner(null);
    setCopiedLink(false);
    startTransition(async () => {
      const res = await resetMemberPasswordAction({
        orgId,
        shopName: orgName,
        email: member.email as string,
        memberName: member.name || undefined,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Recovery link ready.' : res.error || 'Failed to generate reset link.',
        recoveryLink: res.recoveryLink,
      });
    });
  }

  function handleForceSignOut(member: OrganizationTeamMember) {
    if (isPending) return;
    setBanner(null);
    startTransition(async () => {
      const res = await forceSignOutMemberAction({
        orgId,
        memberId: member.id,
        memberName: member.name || member.email || 'Staff Member',
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Signed out.' : res.error || 'Failed to sign out member.',
      });
    });
  }

  function copyRecoveryLink(link: string) {
    navigator.clipboard?.writeText(link).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  }

  return (
    <div className={styles.wrapper} data-testid="shop-staff-dashboard">
      {banner && (
        <div
          className={`${styles.feedbackBanner} ${
            banner.type === 'success' ? styles.feedbackSuccess : styles.feedbackError
          }`}
          role="status"
        >
          <span>{banner.text}</span>
          {banner.recoveryLink && (
            <div className={styles.recoveryRow}>
              <input
                type="text"
                readOnly
                value={banner.recoveryLink}
                className={styles.recoveryInput}
                aria-label="Password recovery link"
              />
              <button
                type="button"
                className={styles.smallBtn}
                onClick={() => copyRecoveryLink(banner.recoveryLink as string)}
              >
                <Symbol name={copiedLink ? 'check' : 'content_copy'} size={13} />
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Summary strip */}
      <div className={styles.summaryStrip}>
        <div className={styles.summaryStat}>
          <span className={styles.summaryLabel}>Total Accounts</span>
          <span className={styles.summaryValue}>{team.length}</span>
        </div>
        <div className={styles.summaryStat}>
          <span className={styles.summaryLabel}>Active Staff</span>
          <span className={styles.summaryValue}>{activeStaffCount}</span>
        </div>
        <div className={styles.summaryStat}>
          <span className={styles.summaryLabel}>Online Now (15m)</span>
          <span className={styles.summaryValue}>{onlineNowCount}</span>
        </div>
        <div className={styles.summaryStat}>
          <span className={styles.summaryLabel}>Logged Events (30d)</span>
          <span className={styles.summaryValue}>{shopActivity.length}</span>
        </div>
      </div>

      {/* Staff Roster & Direct Controls */}
      <div className={styles.card}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
            Staff &amp; Team Controls
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--sf-text-tertiary, #64748b)' }}>
            Inspect each member&apos;s output, switch roles, suspend accounts, force sign-out, or generate password reset links.
          </p>
        </div>

        {team.length === 0 ? (
          <p className={styles.empty}>No team accounts registered for this workshop yet.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Branch</th>
                  <th>Role</th>
                  <th>Orders</th>
                  <th>Actions (7d / 30d)</th>
                  <th>AI (30d)</th>
                  <th>Status &amp; Last Active</th>
                  <th>Controls</th>
                </tr>
              </thead>
              <tbody>
                {team.map((member) => {
                  const initials = (member.name || member.email || 'U')
                    .split(' ')
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  const isOwnerRole = member.role === 'Owner' || member.role === 'OrgAdmin';

                  return (
                    <tr key={member.id}>
                      <td>
                        <div className={styles.profileCell}>
                          <div className={styles.avatar}>
                            {initials}
                            {member.isOnlineNow && <span className={styles.avatarOnline} title="Online now" />}
                          </div>
                          <div>
                            <span className={styles.memberName}>{member.name || 'Unnamed Member'}</span>
                            <span className={styles.memberEmail}>{member.email || 'No email'}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {(member.shopId && branchNameById.get(member.shopId)) || branches[0]?.name || 'Main Branch'}
                      </td>
                      <td>
                        <select
                          aria-label={`Role for ${member.name || member.email || 'member'}`}
                          className={styles.roleSelect}
                          value={member.role || 'Staff'}
                          disabled={isPending}
                          onChange={(e) => handleRoleChange(member, e.target.value)}
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <strong>{member.assignedOrdersCount}</strong> assigned
                        <div style={{ fontSize: '0.73rem', color: 'var(--sf-text-tertiary, #64748b)' }}>
                          {member.completedOrdersCount} ready/delivered
                        </div>
                      </td>
                      <td>
                        <strong>{member.actions7d}</strong> / {member.actions30d}
                      </td>
                      <td>{member.aiCaptures30d}</td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            member.active ? styles.statusActive : styles.statusSuspended
                          }`}
                        >
                          {member.active ? 'Active' : 'Suspended'}
                        </span>
                        <div style={{ fontSize: '0.72rem', color: 'var(--sf-text-tertiary, #64748b)', marginTop: 3 }}>
                          {formatDateTime(member.lastActiveAt)}
                        </div>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          <button
                            type="button"
                            className={styles.smallBtn}
                            onClick={() => setSelectedMemberId(member.id)}
                          >
                            <Symbol name="history" size={12} />
                            <span>Activity</span>
                          </button>
                          {member.email && (
                            <button
                              type="button"
                              className={styles.smallBtn}
                              disabled={isPending}
                              onClick={() => handleResetPassword(member)}
                            >
                              <Symbol name="lock_reset" size={12} />
                              <span>Reset PW</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={styles.smallBtn}
                            disabled={isPending}
                            onClick={() => handleForceSignOut(member)}
                          >
                            <Symbol name="logout" size={12} />
                            <span>Sign Out</span>
                          </button>
                          {!isOwnerRole && (
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${member.active ? styles.dangerBtn : ''}`}
                              disabled={isPending}
                              onClick={() => handleToggleActive(member)}
                            >
                              <span>{member.active ? 'Suspend' : 'Reactivate'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-Shop & Per-Staff Activity Breakdown */}
      <div className={styles.card}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
            {selectedMember
              ? `Activity Breakdown: ${selectedMember.name || selectedMember.email}`
              : `Shop & Staff Activity Breakdown (${orgName})`}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--sf-text-tertiary, #64748b)' }}>
            Filter by individual staff member or category to audit orders, payments, measurements, and AI captures inside this shop.
          </p>
        </div>

        {/* Member filter pills */}
        <div className={styles.pillRow} role="tablist" aria-label="Filter activity by team member">
          <button
            type="button"
            className={`${styles.memberPill} ${selectedMemberId === 'all' ? styles.memberPillActive : ''}`}
            onClick={() => setSelectedMemberId('all')}
          >
            <span>All Shop Activity</span>
            <span className={styles.pillCount}>{shopActivity.length}</span>
          </button>
          {team.map((member) => {
            const count = shopActivity.filter((a) => a.actorId === member.id).length;
            return (
              <button
                key={member.id}
                type="button"
                className={`${styles.memberPill} ${selectedMemberId === member.id ? styles.memberPillActive : ''}`}
                onClick={() => setSelectedMemberId(member.id)}
              >
                {member.isOnlineNow && <span className={styles.onlineDot} />}
                <span>{member.name || member.email || 'Member'}</span>
                <span className={styles.pillCount}>{count}</span>
              </button>
            );
          })}
        </div>

        {/* Category filter + search */}
        <div className={styles.filterRow}>
          <div className={styles.pillRow}>
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                key={cat.key}
                type="button"
                className={`${styles.smallBtn}`}
                style={
                  selectedCategory === cat.key
                    ? {
                        background: 'var(--sf-color-accent, #4f46e5)',
                        color: '#ffffff',
                        borderColor: 'var(--sf-color-accent, #4f46e5)',
                      }
                    : undefined
                }
                onClick={() => setSelectedCategory(cat.key)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search actions, clients, or staff..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Activity table */}
        {filteredActivity.length === 0 ? (
          <p className={styles.empty}>
            No activity matches the current staff or category filter in the last 30 days.
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Staff / Actor</th>
                  <th>Category</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredActivity.map((item) => (
                  <tr key={item.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: 'var(--sf-text-tertiary, #64748b)' }}>
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td>
                      <strong>{item.actorName}</strong>
                      <div style={{ fontSize: '0.72rem', color: 'var(--sf-text-tertiary, #64748b)' }}>
                        {item.actorRole} · {item.shopName}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`${styles.catBadge} ${
                          item.category === 'payment'
                            ? styles.catPayment
                            : item.category === 'ai'
                            ? styles.catAi
                            : item.category === 'expense'
                            ? styles.catExpense
                            : ''
                        }`}
                      >
                        {item.category}
                      </span>
                    </td>
                    <td>{item.actionLabel}</td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--sf-text-secondary, #475569)' }}>
                      {item.details || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}


'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { notifyIfOffline } from '@/lib/offline/requireOnline';
import { useIsDesktop } from '@/lib/hooks/useIsDesktop';
import { resetStaffPasswordAction } from '@/app/actions';
import { resendStaffInviteAction, getPendingStaffInviteIdsAction } from '@/app/auth-actions';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import CircleIconButton from '@/components/ui/CircleIconButton/CircleIconButton';
import Avatar from '@/components/ui/Avatar/Avatar';
import Button from '@/components/ui/Button/Button';
import Input from '@/components/ui/Input/Input';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import ConfirmDialog from '@/components/ui/ConfirmDialog/ConfirmDialog';
import Symbol from '@/components/ui/Symbol/Symbol';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import Skeleton from '@/components/ui/Skeleton/Skeleton';
import type { User, AtelierCraftRole } from '@/lib/types';
import { getStaffDisplayRole } from '@/lib/types';
import {
  BUSINESS_MONTHLY_PRICE_NGN,
  PREMIUM_MONTHLY_PRICE_NGN,
  getEffectivePlanLevel,
  getStaffSeatLimit,
  hasBusinessAccess,
} from '@/lib/subscription';
import { formatCurrency } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import { APP_CONFIG } from '@/lib/config';
import RunPayrollSheet from './_components/RunPayrollSheet';
import StaffRolesGuideModal from './_components/StaffRolesGuideModal';
import PermissionDenied from '@/components/ui/PermissionDenied/PermissionDenied';
import styles from './page.module.css';

type StaffSheetView = 'actions' | 'edit' | 'password' | 'payroll';

const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

const ACCESS_ROLE_HINTS: Record<'Staff' | 'Accountant' | 'BranchManager', string> = {
  Staff:
    'Sees assigned orders, measurements, and cutting slips. Front Desk staff can also record order payments. Shop earnings and payroll stay hidden.',
  Accountant:
    'Records and reconciles payments, tracks collections, and reviews daily cash. Cutting slips stay hidden.',
  BranchManager:
    'Full day-to-day shop access across orders, clients, finances, and team operations.',
};

const PRO_CRAFT_ROLE_OPTIONS: Array<{ value: AtelierCraftRole; label: string }> = [
  { value: 'general', label: 'Workshop Assistant (Orders, Measurements & Progress)' },
  { value: 'front_desk', label: 'Front Desk / Shop Assistant (Intake, Payments & Fittings)' },
  { value: 'apprentice', label: 'Apprentice (Assigned Tasks & Measurements)' },
];

const CRAFT_ROLE_OPTIONS: Array<{ value: AtelierCraftRole; label: string }> = [
  { value: 'cutter', label: 'Cutter (Pattern & Cutting)' },
  { value: 'tailor', label: 'Tailor (Sewing & Assembly)' },
  { value: 'embroiderer', label: 'Embroiderer (Embroidery, Beading & Stoning)' },
  { value: 'finisher', label: 'Finisher (Ironing, Hemming & Packaging)' },
  { value: 'front_desk', label: 'Front Desk / Client Coordinator (Intake, Payments & Fittings)' },
  { value: 'storekeeper', label: 'Storekeeper / Inventory (Fabrics & Supplies)' },
  { value: 'apprentice', label: 'Apprentice (Learning & Prep)' },
  { value: 'general', label: 'General Assistant (All Tasks)' },
];

export default function StaffSettingsPage() {
  const router = useRouter();
  const { user, isOwner } = useAuth();
  const { currentShop, shops, staffMembers, addStaff, updateStaff, isLoaded, orders } = useData();
  const billingShop = (shops ?? []).find((s) => s.isPrimary) ?? currentShop;
  const effectivePlanLevel = getEffectivePlanLevel(billingShop);
  const isPremium = effectivePlanLevel !== 'free';
  const isBusiness = hasBusinessAccess(billingShop);
  const seatLimit = getStaffSeatLimit(billingShop);
  const activeNonOwnerCount = staffMembers.filter(
    (s) => s.role !== 'OrgAdmin' && s.active !== false
  ).length;
  const isAtSeatCap = seatLimit !== null && activeNonOwnerCount >= seatLimit;
  const availableCraftOptions = isBusiness ? CRAFT_ROLE_OPTIONS : PRO_CRAFT_ROLE_OPTIONS;
  const { showToast } = useToast();
  const isDesktop = useIsDesktop();

  const [upsellContext, setUpsellContext] = useState<'pro' | 'business_seats' | 'business_payroll'>('pro');

  const [activeStaff, setActiveStaff] = useState<User | null>(null);
  const [sheetView, setSheetView] = useState<StaffSheetView>('actions');
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<'Staff' | 'BranchManager' | 'Accountant'>('Staff');
  const [editCraftRole, setEditCraftRole] = useState<AtelierCraftRole>('general');
  const [editPayrollType, setEditPayrollType] = useState<User['payrollType']>('none');
  const [editPayrollAmount, setEditPayrollAmount] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState<User | null>(null);

  const [resetEmailSentTo, setResetEmailSentTo] = useState<string | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);

  const [isAddSheetOpen, setIsAddSheetOpen] = useState(false);
  const [isPayrollSheetOpen, setIsPayrollSheetOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isUpsellOpen, setIsUpsellOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'Staff' | 'BranchManager' | 'Accountant'>('Staff');
  const [newStaffCraftRole, setNewStaffCraftRole] = useState<AtelierCraftRole>('general');
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState('');
  const [invitedStaff, setInvitedStaff] = useState<{ name: string; email: string } | null>(null);
  const [resendingInvite, setResendingInvite] = useState(false);
  const [pendingInviteIds, setPendingInviteIds] = useState<string[]>([]);
  const [pendingInviteLoaded, setPendingInviteLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!currentShop?.id || !isOwner || typeof getPendingStaffInviteIdsAction !== 'function') {
      return;
    }
    getPendingStaffInviteIdsAction(currentShop.id)
      .then((res) => {
        if (!cancelled && res && Array.isArray(res.pendingIds)) {
          setPendingInviteIds(res.pendingIds);
          setPendingInviteLoaded(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentShop?.id, isOwner, staffMembers.length]);

  const resolveEditableCraftRole = (staff: User): AtelierCraftRole => {
    const currentCraft = staff.craftRole || 'general';
    if (availableCraftOptions.some((opt) => opt.value === currentCraft)) {
      return currentCraft;
    }
    return 'general';
  };

  const openInviteFlow = () => {
    if (!isPremium) {
      setUpsellContext('pro');
      setIsUpsellOpen(true);
      return;
    }
    if (isAtSeatCap) {
      setUpsellContext('business_seats');
      setIsUpsellOpen(true);
      return;
    }
    setAddError('');
    setInvitedStaff(null);
    setNewStaffRole('Staff');
    setNewStaffCraftRole(isBusiness ? 'tailor' : 'general');
    setIsAddSheetOpen(true);
  };

  const openPayrollFlow = () => {
    if (!isBusiness) {
      setUpsellContext('business_payroll');
      setIsUpsellOpen(true);
      return;
    }
    setIsPayrollSheetOpen(true);
  };

  const openStaffSheet = (staff: User) => {
    setActiveStaff(staff);
    setEditRole(
      isBusiness && (staff.role === 'BranchManager' || staff.role === 'Accountant')
        ? staff.role
        : 'Staff'
    );
    setEditCraftRole(resolveEditableCraftRole(staff));
    setEditName(staff.name);
    setEditError('');
    setSheetView('actions');
    setResetEmailSentTo(null);
  };

  const closeStaffSheet = () => {
    setActiveStaff(null);
    setEditError('');
  };

  const handleSavePayroll = async () => {
    if (!activeStaff) return;
    setSavingEdit(true);
    setEditError('');
    try {
      const parsedAmount = Number(editPayrollAmount) || 0;
      const safeAmount =
        editPayrollType === 'none'
          ? 0
          : editPayrollType === 'percentage'
            ? Math.min(100, Math.max(0, parsedAmount))
            : Math.max(0, parsedAmount);
      await updateStaff(activeStaff.uid, {
        payrollType: editPayrollType,
        payrollAmount: safeAmount,
      });
      setSheetView('actions');
      showToast('Payroll structure updated', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save payroll structure';
      setEditError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!activeStaff) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError('Full name is required.');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      const effectiveRole: 'Staff' | 'BranchManager' | 'Accountant' = isBusiness ? editRole : 'Staff';
      const resolvedCraft: AtelierCraftRole =
        effectiveRole === 'Accountant' ? 'general' : editCraftRole;
      const updates: Partial<User> = {
        name: trimmedName,
        craftRole: resolvedCraft,
      };
      if (activeStaff.role !== 'OrgAdmin') {
        updates.role = effectiveRole;
      }
      await updateStaff(activeStaff.uid, updates);
      showToast('Staff member updated', 'success');
      closeStaffSheet();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update staff member';
      setEditError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetPassword = async () => {
    if (!activeStaff || !user) return;
    setResettingPassword(true);
    try {
      const result = await resetStaffPasswordAction(activeStaff.uid);
      if (!result || result.error) {
        showToast(result?.error ?? 'Could not send password reset email', 'error');
      } else {
        setResetEmailSentTo(result.email || activeStaff.email);
        showToast(`Password reset email sent to ${result.email || activeStaff.email}`, 'success');
      }
    } finally {
      setResettingPassword(false);
    }
  };

  const handleToggleActive = async () => {
    if (!confirmDeactivate) return;
    const staff = confirmDeactivate;
    setConfirmDeactivate(null);
    const currentlyActive = staff.active !== false;
    try {
      await updateStaff(staff.uid, { active: !currentlyActive });
      showToast(currentlyActive ? 'Staff member deactivated' : 'Staff member reactivated', 'success');
      closeStaffSheet();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update staff status', 'error');
    }
  };

  const handleResendInvite = async (staff: User) => {
    setResendingInvite(true);
    try {
      const result = await resendStaffInviteAction(staff.uid);
      if (result?.error) {
        showToast(result.error, 'error');
      } else {
        showToast(`Invitation email resent to ${staff.email}`, 'success');
        closeStaffSheet();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not resend invitation email', 'error');
    } finally {
      setResendingInvite(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      setAddError("Please enter the team member's full name.");
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.includes('..')) {
      setAddError('Please enter a valid email address (e.g. chioma.eze@gmail.com).');
      return;
    }
    const duplicate = staffMembers.find(
      (s) => s.email && s.email.trim().toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      setAddError(`${duplicate.name} (${normalizedEmail}) is already on your team.`);
      return;
    }

    if (notifyIfOffline(showToast, 'Sending staff invitations')) {
      setAddError('You are offline. Connect to the internet to send a staff invitation.');
      return;
    }

    setAddLoading(true);
    setAddError('');
    try {
      const effectiveRole: 'Staff' | 'BranchManager' | 'Accountant' = isBusiness
        ? newStaffRole
        : 'Staff';
      const resolvedCraftRole: AtelierCraftRole =
        effectiveRole === 'Accountant' ? 'general' : newStaffCraftRole;
      await addStaff(trimmedName, normalizedEmail, undefined, effectiveRole, resolvedCraftRole);
      setInvitedStaff({ name: trimmedName, email: normalizedEmail });
      setName('');
      setEmail('');
      setNewStaffRole('Staff');
      setNewStaffCraftRole(isBusiness ? 'tailor' : 'general');
      showToast(`Invitation sent to ${trimmedName}`, 'success');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Could not invite team member';
      setAddError(errorMsg);
      showToast(errorMsg, 'error');
    } finally {
      setAddLoading(false);
    }
  };

  const isOwnerAccount = Boolean(
    activeStaff && (activeStaff.role === 'OrgAdmin' || activeStaff.uid === user?.uid)
  );
  const seatPercent =
    seatLimit && seatLimit > 0 ? Math.min(100, Math.round((activeNonOwnerCount / seatLimit) * 100)) : 0;

  // Role Gate: Inclusive Permission Screen for Authorized Workshop Staff
  if (user && !isOwner) {
    return (
      <PageLayout
        width="narrow"
        header={
          <TopBar
            title="Staff & Tailors"
            showBack={!isDesktop}
            onBack={() => router.push(ROUTES.settings)}
          />
        }
      >
        <PermissionDenied
          requiredRole="owner"
          shopName={currentShop?.name}
          currentRoleTitle={getStaffDisplayRole(user)}
        />
      </PageLayout>
    );
  }

  const rosterCard = (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <h2 className={styles.cardHeaderTitle}>Workshop Team</h2>
        <span className={styles.cardHeaderMeta}>
          {staffMembers.length} {staffMembers.length === 1 ? 'member' : 'members'}
        </span>
      </div>
      {staffMembers.map((staff) => {
        const isActive = staff.active !== false;
        const craftLabel = getStaffDisplayRole(staff);
        return (
          <button
            key={staff.uid}
            type="button"
            className={styles.row}
            onClick={() => openStaffSheet(staff)}
          >
            <Avatar name={staff.name} imageUrl={staff.avatarUrl} size="sm" />
            <span className={styles.textCol}>
              <span className={styles.label}>
                {staff.name}
                <span
                  className={`${styles.craftBadge} ${
                    staff.role === 'OrgAdmin'
                      ? styles.craftBadgeOwner
                      : staff.role === 'BranchManager'
                        ? styles.craftBadgeManager
                        : staff.craftRole === 'apprentice'
                          ? styles.craftBadgeApprentice
                          : ''
                  }`}
                >
                  {craftLabel}
                </span>
                {pendingInviteIds.includes(staff.uid) && (
                  <span className={styles.pendingBadge}>Pending Invite</span>
                )}
                {!isActive && <span className={styles.inactiveBadge}>Inactive</span>}
              </span>
              <span className={styles.subtitle}>
                {staff.payrollType === 'piece_rate' && staff.payrollAmount
                  ? `${formatCurrency(staff.payrollAmount, currentShop?.currency)} / piece`
                  : staff.payrollType === 'salary' && staff.payrollAmount
                    ? `${formatCurrency(staff.payrollAmount, currentShop?.currency)} / wk`
                    : staff.role === 'OrgAdmin'
                      ? 'Workshop Owner'
                      : staff.role === 'BranchManager'
                        ? 'Branch Manager'
                        : staff.role === 'Accountant'
                          ? 'Accountant'
                          : staff.craftRole === 'apprentice'
                            ? 'Apprentice Stipend'
                            : 'Workshop Staff'}{' '}
                · {staff.email}
              </span>
            </span>
            <Symbol name="chevron_right" size={18} className={styles.chevron} />
          </button>
        );
      })}
    </div>
  );

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Staff & Tailors"
            showBack
            onBack={() => router.push(ROUTES.settings)}
            rightAction={
              <CircleIconButton
                icon={<Symbol name="person_add" size={18} />}
                onClick={openInviteFlow}
                ariaLabel="Register employee"
              />
            }
          />
        ) : undefined
      }
    >
      <div className={styles.pageStack}>
        {isDesktop && (
          <header className={styles.desktopHeader}>
            <div className={styles.desktopHeaderLeft}>
              <div className={styles.desktopTitleRow}>
                <h1 className={styles.desktopTitle}>Staff &amp; Tailors</h1>
                <span
                  className={`${styles.planPill} ${isBusiness ? styles.planPillBusiness : ''}`}
                >
                  {isBusiness
                    ? 'Business · Unlimited seats'
                    : effectivePlanLevel === 'pro' && seatLimit !== null
                      ? `Pro · ${activeNonOwnerCount}/${seatLimit} staff seats`
                      : 'Free Plan'}
                </span>
              </div>
              <p className={styles.desktopSubtitle}>
                Invite team members, assign workshop floor roles, and update permissions anytime.
              </p>
            </div>
            <div className={styles.desktopActions}>
              <button
                type="button"
                className={styles.secondaryActionBtn}
                onClick={() => setIsGuideOpen(true)}
              >
                <Symbol name="info" size={16} />
                <span>Roles Guide</span>
              </button>
              <button
                type="button"
                className={styles.secondaryActionBtn}
                onClick={openPayrollFlow}
              >
                <Symbol name="payments" size={16} />
                <span>{isBusiness ? 'Run Weekly Payroll' : 'Run Weekly Payroll · Business'}</span>
              </button>
              <button
                type="button"
                className={styles.primaryActionBtn}
                onClick={openInviteFlow}
                aria-label="Register employee"
              >
                <Symbol name="person_add" size={16} />
                <span>Invite Team Member</span>
              </button>
            </div>
          </header>
        )}

        {!isLoaded ? (
          <div className={styles.card}>
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        ) : staffMembers.length === 0 ? (
          <EmptyState
            icon={<Symbol name="group" size={40} />}
            title="No staff yet"
            description={
              isPremium
                ? 'Invite your first front desk assistant, cutter, tailor, or apprentice to get started.'
                : 'Staff accounts start on Bespoke Pro — upgrade to add your first team member.'
            }
            action={{
              label: isPremium ? 'Invite Team Member' : 'View Plans',
              onClick: openInviteFlow,
            }}
          />
        ) : isDesktop ? (
          <div className={styles.desktopGrid}>
            <div className={styles.mainColumn}>{rosterCard}</div>

            <aside className={styles.sideColumn}>
              {effectivePlanLevel === 'pro' && seatLimit !== null && (
                <div className={styles.railCard} data-testid="pro-seat-counter">
                  <div className={styles.railCardHeader}>
                    <h3 className={styles.railCardTitle}>
                      {activeNonOwnerCount} / {seatLimit} staff seats used (+ Owner)
                    </h3>
                    <button
                      type="button"
                      className={styles.guideBtn}
                      onClick={() => router.push(`${ROUTES.settingsBilling}?from=staff_seats`)}
                    >
                      Business
                    </button>
                  </div>
                  <div className={styles.seatMeterTrack}>
                    <div
                      className={`${styles.seatMeterFill} ${isAtSeatCap ? styles.seatMeterFillFull : ''}`}
                      style={{ width: `${seatPercent}%` }}
                    />
                  </div>
                  <p className={styles.guideSubtitle}>
                    Upgrade to Business for unlimited staff, Branch Manager &amp; Accountant roles, and automated piece-rate payroll.
                  </p>
                </div>
              )}

              <div className={styles.railCard}>
                <div className={styles.railCardHeader}>
                  <h3 className={styles.railCardTitle}>Roles &amp; Permissions</h3>
                  <button
                    type="button"
                    className={styles.guideBtn}
                    onClick={() => setIsGuideOpen(true)}
                  >
                    View Guide
                  </button>
                </div>
                <ul className={styles.railFeatureList}>
                  <li className={styles.railFeatureItem}>
                    <Symbol name="check_circle" size={15} className={styles.railFeatureIcon} />
                    <span>
                      <strong>Front Desk</strong> can record order payments anytime on Pro and Business; voiding stays locked to Owners and Accountants.
                    </span>
                  </li>
                  <li className={styles.railFeatureItem}>
                    <Symbol name="check_circle" size={15} className={styles.railFeatureIcon} />
                    <span>
                      Roles are flexible — click any team member to update their specialty or access level anytime.
                    </span>
                  </li>
                </ul>
              </div>
            </aside>
          </div>
        ) : (
          <div className={styles.pageStack}>
            {effectivePlanLevel === 'pro' && seatLimit !== null && (
              <div className={styles.guideBanner} data-testid="pro-seat-counter">
                <div className={styles.guideBannerLeft}>
                  <div className={styles.guideIconWrap}>
                    <Symbol name="group" size={18} />
                  </div>
                  <div>
                    <h3 className={styles.guideTitle}>
                      {activeNonOwnerCount} / {seatLimit} staff seats used (+ Owner)
                    </h3>
                    <p className={styles.guideSubtitle}>
                      Need unlimited staff, Branch Manager &amp; Accountant roles, or piece-rate payroll? Upgrade to Business.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.guideBtn}
                  onClick={() => router.push(`${ROUTES.settingsBilling}?from=staff_seats`)}
                >
                  Business
                </button>
              </div>
            )}

            <div className={styles.guideBanner}>
              <div className={styles.guideBannerLeft}>
                <div className={styles.guideIconWrap}>
                  <Symbol name="info" size={18} />
                </div>
                <div>
                  <h3 className={styles.guideTitle}>Roles &amp; Access Levels Guide</h3>
                  <p className={styles.guideSubtitle}>
                    Compare Pro vs. Business permissions and workshop floor roles.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className={styles.guideBtn}
                onClick={() => setIsGuideOpen(true)}
              >
                View Guide
              </button>
            </div>

            {rosterCard}

            <div className={styles.mobilePayrollWrap}>
              <Button variant="secondary" onClick={openPayrollFlow} fullWidth>
                <Symbol name="payments" size={18} />{' '}
                {isBusiness ? 'Run Weekly Payroll' : 'Run Weekly Payroll · Business'}
              </Button>
            </div>
          </div>
        )}
      </div>

      <BottomSheet
        isOpen={!!activeStaff}
        onClose={closeStaffSheet}
        title={activeStaff?.name}
        variant="panel"
      >
        {activeStaff && sheetView === 'actions' && (
          <div className={styles.actionList}>
            <div className={styles.staffSummaryCard}>
              <Avatar name={activeStaff.name} imageUrl={activeStaff.avatarUrl} size="sm" />
              <div className={styles.staffSummaryMeta}>
                <span className={styles.staffSummaryName}>{getStaffDisplayRole(activeStaff)}</span>
                <span className={styles.staffSummaryEmail}>{activeStaff.email}</span>
              </div>
            </div>

            <button
              type="button"
              className={styles.actionRow}
              onClick={() => {
                setEditName(activeStaff.name);
                setEditRole(
                  isBusiness &&
                    (activeStaff.role === 'BranchManager' || activeStaff.role === 'Accountant')
                    ? activeStaff.role
                    : 'Staff'
                );
                setEditCraftRole(resolveEditableCraftRole(activeStaff));
                setEditError('');
                setSheetView('edit');
              }}
            >
              <Symbol name="edit" size={20} className={styles.actionIcon} />
              <span>Edit Details &amp; Role</span>
            </button>
            <button
              type="button"
              className={styles.actionRow}
              onClick={() => {
                if (!isBusiness) {
                  closeStaffSheet();
                  setUpsellContext('business_payroll');
                  setIsUpsellOpen(true);
                  return;
                }
                setEditPayrollType(activeStaff.payrollType || 'none');
                setEditPayrollAmount(activeStaff.payrollAmount ? String(activeStaff.payrollAmount) : '');
                setEditError('');
                setSheetView('payroll');
              }}
            >
              <Symbol name="payments" size={20} className={styles.actionIcon} />
              <span>{isBusiness ? 'Payment Structure' : 'Payment Structure · Business'}</span>
            </button>
            <button
              type="button"
              className={styles.actionRow}
              onClick={() => {
                setResetEmailSentTo(null);
                setSheetView('password');
              }}
            >
              <Symbol name="lock_reset" size={20} className={styles.actionIcon} />
              <span>Send Password Reset Email</span>
            </button>
            {!isOwnerAccount && (!pendingInviteLoaded || pendingInviteIds.includes(activeStaff.uid)) && (
              <button
                type="button"
                className={styles.actionRow}
                disabled={resendingInvite}
                onClick={() => handleResendInvite(activeStaff)}
              >
                <Symbol name="mail" size={20} className={styles.actionIcon} />
                <span>{resendingInvite ? 'Sending Invite...' : 'Resend Invite Email'}</span>
              </button>
            )}
            {!isOwnerAccount && (
              <button
                type="button"
                className={styles.actionRow}
                onClick={() => setConfirmDeactivate(activeStaff)}
              >
                <Symbol
                  name={activeStaff.active !== false ? 'person_off' : 'person'}
                  size={20}
                  className={`${styles.actionIcon} ${activeStaff.active !== false ? styles.actionIconDanger : ''}`}
                />
                <span className={activeStaff.active !== false ? styles.actionLabelDanger : ''}>
                  {activeStaff.active !== false ? 'Deactivate' : 'Reactivate'}
                </span>
              </button>
            )}
          </div>
        )}

        {activeStaff && sheetView === 'edit' && (
          <div className={styles.sheetBody}>
            <Input
              label="Full Name"
              value={editName}
              onChange={(e) => {
                setEditName(e.target.value);
                if (editError) setEditError('');
              }}
            />

            {activeStaff.role !== 'OrgAdmin' &&
              (isBusiness ? (
                <div className={styles.fieldGroup}>
                  <label htmlFor="edit-staff-role" className={styles.fieldLabel}>
                    App Access Level
                  </label>
                  <select
                    id="edit-staff-role"
                    value={editRole}
                    onChange={(e) =>
                      setEditRole(e.target.value as 'Staff' | 'BranchManager' | 'Accountant')
                    }
                    className={styles.selectInput}
                  >
                    <option value="Staff">Workshop Staff (Orders &amp; Production)</option>
                    <option value="Accountant">Accountant (Payments &amp; Reconciliation)</option>
                    <option value="BranchManager">Workshop Manager (Full Shop Access)</option>
                  </select>
                  <p className={styles.hintText}>{ACCESS_ROLE_HINTS[editRole]}</p>
                </div>
              ) : (
                <div className={styles.planNoteCard}>
                  <p className={styles.planNoteTitle}>App Access Level: Workshop Staff (Pro)</p>
                  <p className={styles.planNoteText}>
                    Revenue totals stay private. Assign <strong>Front Desk</strong> below if this team member needs to record order payments. Accountant and Branch Manager roles unlock on Business.
                  </p>
                </div>
              ))}

            {(!isBusiness || editRole !== 'Accountant') && (
              <div className={styles.fieldGroup}>
                <label htmlFor="edit-staff-specialty" className={styles.fieldLabel}>
                  {isBusiness ? 'Workshop Specialty' : 'Workshop Floor Role'}
                </label>
                <select
                  id="edit-staff-specialty"
                  value={editCraftRole}
                  onChange={(e) => setEditCraftRole(e.target.value as AtelierCraftRole)}
                  className={styles.selectInput}
                >
                  {availableCraftOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {!isBusiness && (
                  <p className={styles.hintText}>
                    You can switch between Workshop Assistant, Front Desk, and Apprentice anytime.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              className={styles.learnMoreLink}
              onClick={() => setIsGuideOpen(true)}
            >
              <Symbol name="info" size={14} />
              <span>Learn about roles &amp; access levels</span>
            </button>

            {editError && (
              <p className={styles.errorBox} role="alert">
                {editError}
              </p>
            )}

            <div className={styles.sheetActions}>
              <Button variant="ghost" onClick={() => setSheetView('actions')}>
                Back
              </Button>
              <Button variant="primary" loading={savingEdit} onClick={handleSaveEdit}>
                Save
              </Button>
            </div>
          </div>
        )}

        {activeStaff && sheetView === 'payroll' && (
          <div className={styles.sheetBody}>
            <div className={styles.fieldGroup}>
              <label htmlFor="edit-payroll-type" className={styles.fieldLabel}>
                Payment Structure
              </label>
              <select
                id="edit-payroll-type"
                value={editPayrollType}
                onChange={(e) => setEditPayrollType(e.target.value as User['payrollType'])}
                className={styles.selectInput}
              >
                <option value="none">None (Unpaid / Volunteer)</option>
                <option value="salary">Fixed Weekly Salary</option>
                <option value="piece_rate">Flat Rate Per Garment</option>
                <option value="percentage">Percentage of Labor Cost</option>
              </select>
            </div>

            {editPayrollType !== 'none' && (
              <Input
                label={
                  editPayrollType === 'salary'
                    ? 'Weekly Amount'
                    : editPayrollType === 'piece_rate'
                      ? 'Amount Per Garment'
                      : 'Percentage (%)'
                }
                type="number"
                placeholder={editPayrollType === 'percentage' ? 'e.g. 15' : 'e.g. 5000'}
                value={editPayrollAmount}
                onChange={(e) => setEditPayrollAmount(e.target.value)}
              />
            )}

            {editError && (
              <p className={styles.errorBox} role="alert">
                {editError}
              </p>
            )}

            <div className={styles.sheetActions}>
              <Button variant="ghost" onClick={() => setSheetView('actions')}>
                Back
              </Button>
              <Button variant="primary" loading={savingEdit} onClick={handleSavePayroll}>
                Save
              </Button>
            </div>
          </div>
        )}

        {activeStaff && sheetView === 'password' && (
          <div className={styles.sheetBody} data-testid="staff-reset-password-sheet">
            {resetEmailSentTo ? (
              <>
                <div className={styles.inviteSuccessCard}>
                  <h4 className={styles.inviteSuccessTitle}>
                    <Symbol name="check_circle" size={18} />
                    <span>Reset Link Sent</span>
                  </h4>
                  <p className={styles.hintText}>
                    We sent a password reset link to <strong>{resetEmailSentTo}</strong>. Once{' '}
                    {activeStaff.name} clicks the link, they can choose a new password right away.
                  </p>
                </div>
                <Button variant="primary" onClick={closeStaffSheet}>
                  Done
                </Button>
              </>
            ) : (
              <>
                <p className={styles.hintText}>
                  We&apos;ll email a secure password reset link to <strong>{activeStaff.email}</strong>{' '}
                  so {activeStaff.name} can set a new password directly.
                </p>
                <div className={styles.sheetActions}>
                  <Button variant="ghost" onClick={() => setSheetView('actions')}>
                    Back
                  </Button>
                  <Button variant="primary" loading={resettingPassword} onClick={handleResetPassword}>
                    Send Reset Email
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </BottomSheet>

      <ConfirmDialog
        isOpen={!!confirmDeactivate}
        onClose={() => setConfirmDeactivate(null)}
        onConfirm={handleToggleActive}
        title={
          confirmDeactivate?.active !== false
            ? `Deactivate ${confirmDeactivate?.name}?`
            : `Reactivate ${confirmDeactivate?.name}?`
        }
        description={
          confirmDeactivate?.active !== false
            ? "They'll lose access to the app immediately. Their past orders and history stay intact."
            : "They'll be able to log in again right away."
        }
        confirmLabel={confirmDeactivate?.active !== false ? 'Deactivate' : 'Reactivate'}
        destructive={confirmDeactivate?.active !== false}
      />

      <BottomSheet
        isOpen={isAddSheetOpen}
        onClose={() => {
          setIsAddSheetOpen(false);
          setInvitedStaff(null);
          setAddError('');
        }}
        title={invitedStaff ? 'Invitation Sent' : 'Invite Team Member'}
        variant="panel"
      >
        {invitedStaff ? (
          <div className={styles.sheetBody} data-testid="staff-invited-confirmation">
            <div className={styles.inviteSuccessCard}>
              <h4 className={styles.inviteSuccessTitle}>
                <Symbol name="check_circle" size={18} />
                <span>Invite Dispatched</span>
              </h4>
              <p className={styles.hintText}>
                We sent a verification invite email to <strong>{invitedStaff.email}</strong> for{' '}
                <strong>{invitedStaff.name}</strong>.
              </p>
              <p className={styles.hintText}>
                Once they click the link in their inbox, their email will be verified and they will choose their own password to join {currentShop?.name || APP_CONFIG.name}.
              </p>
            </div>
            <div className={styles.sheetActions}>
              <Button
                variant="secondary"
                onClick={() => {
                  const msg = encodeURIComponent(
                    `Hello ${invitedStaff.name}, I just invited you to join ${currentShop?.name || APP_CONFIG.name} on ${APP_CONFIG.name}. Please check your email (${invitedStaff.email}) and click the invite link to verify your account and set your password.`
                  );
                  window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
                }}
              >
                Notify via WhatsApp
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setIsAddSheetOpen(false);
                  setInvitedStaff(null);
                }}
              >
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAddStaff} className={styles.sheetBody} noValidate>
            <Input
              label="Full Name"
              placeholder="e.g. Chioma Eze"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (addError) setAddError('');
              }}
              required
            />
            <Input
              label="Email Address"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. chioma.eze@gmail.com"
              value={email}
              error={
                email.trim().length > 0 &&
                (!EMAIL_PATTERN.test(email.trim().toLowerCase()) || email.trim().includes('..'))
                  ? 'Enter a valid email address (e.g. name@example.com)'
                  : undefined
              }
              onChange={(e) => {
                setEmail(e.target.value);
                if (addError) setAddError('');
              }}
              required
            />
            <p className={styles.hintText}>
              We&apos;ll email them a secure verification link so they can set their own password.
            </p>

            {isBusiness ? (
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="new-staff-role">
                  App Access Level
                </label>
                <select
                  id="new-staff-role"
                  value={newStaffRole}
                  onChange={(e) =>
                    setNewStaffRole(e.target.value as 'Staff' | 'BranchManager' | 'Accountant')
                  }
                  className={styles.selectInput}
                >
                  <option value="Staff">Workshop Staff (Orders &amp; Production)</option>
                  <option value="Accountant">Accountant (Payments &amp; Reconciliation)</option>
                  <option value="BranchManager">Workshop Manager (Full Shop Access)</option>
                </select>
                <p className={styles.hintText}>{ACCESS_ROLE_HINTS[newStaffRole]}</p>
              </div>
            ) : (
              <div className={styles.planNoteCard}>
                <p className={styles.planNoteTitle}>Pro Access: Workshop Staff</p>
                <p className={styles.planNoteText}>
                  Revenue and profit stay private. Choose <strong>Front Desk</strong> below if they should record order payments. Upgrade to Business for Accountant and Branch Manager roles.
                </p>
              </div>
            )}

            {(!isBusiness || newStaffRole !== 'Accountant') && (
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="new-staff-specialty">
                  {isBusiness ? 'Workshop Specialty' : 'Role'}
                </label>
                <select
                  id="new-staff-specialty"
                  value={newStaffCraftRole}
                  onChange={(e) => setNewStaffCraftRole(e.target.value as AtelierCraftRole)}
                  className={styles.selectInput}
                >
                  {availableCraftOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {!isBusiness && (
                  <p className={styles.hintText}>
                    Specialized craft roles (Cutter, Tailor, Embroiderer, Finisher, Storekeeper) unlock on Business. You can change any role later.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              className={styles.learnMoreLink}
              onClick={() => setIsGuideOpen(true)}
            >
              <Symbol name="info" size={14} />
              <span>Learn about roles &amp; access levels</span>
            </button>

            {addError && (
              <p className={styles.errorBox} role="alert">
                {addError}
              </p>
            )}

            <Button type="submit" variant="primary" loading={addLoading}>
              Send Invite Email
            </Button>
          </form>
        )}
      </BottomSheet>

      <BottomSheet
        isOpen={isUpsellOpen}
        onClose={() => setIsUpsellOpen(false)}
        title={
          upsellContext === 'business_payroll'
            ? 'Automated Piece-Rate Payroll'
            : upsellContext === 'business_seats'
              ? 'Need More Than 3 Staff?'
              : 'Staff Accounts'
        }
        variant="modal"
      >
        <div className={styles.sheetBody}>
          <p className={styles.hintText}>
            {upsellContext === 'business_payroll'
              ? `Automated piece-rate and weekly salary payroll runs are available on Bespoke Business (₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo), along with unlimited staff, Branch Manager & Accountant roles, anti-theft audit logs, and multi-branch support.`
              : upsellContext === 'business_seats'
                ? `Your Pro plan includes up to 3 staff (+ Owner). Upgrade to Bespoke Business (₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo) for unlimited staff seats, specialized craft roles, payroll runs, and audit logs.`
                : `Adding team members starts on Bespoke Pro (₦${PREMIUM_MONTHLY_PRICE_NGN.toLocaleString()}/mo for up to 3 staff + Owner) and scales to unlimited staff on Bespoke Business (₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo).`}
          </p>
          <Button
            variant="primary"
            onClick={() => {
              setIsUpsellOpen(false);
              router.push(`${ROUTES.settingsBilling}?from=staff_seats`);
            }}
          >
            View Plans
          </Button>
        </div>
      </BottomSheet>

      <RunPayrollSheet
        isOpen={isPayrollSheetOpen}
        onClose={() => setIsPayrollSheetOpen(false)}
        staffMembers={staffMembers}
        orders={orders}
        currency={currentShop?.currency || 'NGN'}
      />

      <StaffRolesGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        isBusiness={isBusiness}
      />
    </PageLayout>
  );
}

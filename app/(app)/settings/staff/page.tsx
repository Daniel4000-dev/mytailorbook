'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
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

const ACCESS_ROLE_HINTS: Record<'Staff' | 'Accountant' | 'BranchManager', string> = {
  Staff: 'Sees assigned orders, measurements, and cutting slips. Client phone numbers, shop earnings, and payroll stay hidden.',
  Accountant: 'Records payments, reconciles daily cash, and tracks collections. Cutting specs stay hidden.',
  BranchManager: 'Full day-to-day shop access across orders, clients, finances, and team operations.',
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
  { value: 'front_desk', label: 'Front Desk / Client Coordinator (Intake & Fittings)' },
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
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [currentShop?.id, isOwner, staffMembers.length]);

  const openStaffSheet = (staff: User) => {
    setActiveStaff(staff);
    setEditRole(
      staff.role === 'BranchManager' || staff.role === 'Accountant' ? staff.role : 'Staff'
    );
    setEditCraftRole(staff.craftRole || 'general');
    setEditName(staff.name);
    setSheetView('actions');
    setResetEmailSentTo(null);
  };

  const closeStaffSheet = () => setActiveStaff(null);

  const handleSavePayroll = async () => {
    if (!activeStaff) return;
    setSavingEdit(true);
    try {
      await updateStaff(activeStaff.uid, {
        payrollType: editPayrollType,
        payrollAmount: editPayrollType === 'none' ? 0 : Number(editPayrollAmount) || 0
      });
      setSheetView('actions');
      showToast('Payroll structure updated', 'success');
    } catch {
      showToast('Could not save payroll structure', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!activeStaff) return;
    setSavingEdit(true);
    try {
      const updates: Partial<User> = {
        name: editName,
        craftRole: editRole === 'Accountant' ? 'general' : editCraftRole,
      };
      if (activeStaff.role !== 'OrgAdmin') {
        updates.role = editRole;
      }
      await updateStaff(activeStaff.uid, updates);
      showToast('Staff member updated', 'success');
      closeStaffSheet();
    } catch {
      showToast('Could not update staff member', 'error');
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
    } catch {
      showToast('Could not update staff status', 'error');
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
    if (!name.trim() || !email.trim()) return;
    setAddLoading(true);
    setAddError('');
    try {
      const trimmedName = name.trim();
      const normalizedEmail = email.trim().toLowerCase();
      const resolvedCraftRole: AtelierCraftRole =
        newStaffRole === 'Accountant' ? 'general' : newStaffCraftRole;
      await addStaff(trimmedName, normalizedEmail, undefined, newStaffRole, resolvedCraftRole);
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

  return (
    <PageLayout width="narrow"
      header={
        <TopBar
          title="Staff & Tailors"
          showBack={!isDesktop}
          onBack={() => router.push(ROUTES.settings)}
          rightAction={
            <CircleIconButton
              icon={<Symbol name="person_add" size={18} />}
              onClick={() => {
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
                setNewStaffRole('Staff');
                setNewStaffCraftRole(isBusiness ? 'tailor' : 'general');
                setIsAddSheetOpen(true);
              }}
              ariaLabel="Register employee"
            />
          }
        />
      }
    >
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
              ? 'Add your first cutter, tailor, or apprentice to get started.'
              : 'Staff accounts are a Premium feature — upgrade to add your first team member.'
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {effectivePlanLevel === 'pro' && seatLimit !== null && (
            <div className={styles.guideBanner} data-testid="pro-seat-counter">
              <div className={styles.guideBannerLeft}>
                <Symbol name="group" size={20} className={styles.guideIcon} />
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
                onClick={() => router.push(ROUTES.settingsBilling)}
              >
                Business
              </button>
            </div>
          )}

          {/* Educative Roles & Access Level Guide Banner */}
          <div className={styles.guideBanner}>
            <div className={styles.guideBannerLeft}>
              <Symbol name="info" size={20} className={styles.guideIcon} />
              <div>
                <h3 className={styles.guideTitle}>Roles &amp; Access Levels Guide</h3>
                <p className={styles.guideSubtitle}>Learn about app login permissions and workshop floor specialties.</p>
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

          <div className={styles.card}>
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
                        className={`${styles.craftBadge} ${staff.role === 'OrgAdmin'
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
                                  : 'Workshop Staff'} · {staff.email}
                    </span>
                  </span>
                  <Symbol name="chevron_right" size={18} className={styles.chevron} />
                </button>
              );
            })}
          </div>

          <Button
            variant="secondary"
            onClick={() => {
              if (!isBusiness) {
                setUpsellContext('business_payroll');
                setIsUpsellOpen(true);
                return;
              }
              setIsPayrollSheetOpen(true);
            }}
            fullWidth
          >
            <Symbol name="payments" size={18} />{' '}
            {isBusiness ? 'Run Weekly Payroll' : 'Run Weekly Payroll · Business'}
          </Button>
        </div>
      )}

      <BottomSheet isOpen={!!activeStaff} onClose={closeStaffSheet} title={activeStaff?.name}>
        {activeStaff && sheetView === 'actions' && (
          <div className={styles.actionList}>
            <button
              type="button"
              className={styles.actionRow}
              onClick={() => {
                setEditName(activeStaff.name);
                setEditRole(
                  activeStaff.role === 'BranchManager' || activeStaff.role === 'Accountant'
                    ? activeStaff.role
                    : 'Staff'
                );
                setEditCraftRole(activeStaff.craftRole || 'general');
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
            {(!pendingInviteLoaded || pendingInviteIds.includes(activeStaff.uid)) && (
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
          </div>
        )}

        {activeStaff && sheetView === 'edit' && (
          <div className={styles.sheetBody}>
            <Input label="Full Name" value={editName} onChange={(e) => setEditName(e.target.value)} />
            {activeStaff.role !== 'OrgAdmin' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '14px' }}>
                <label htmlFor="edit-staff-role" style={{ fontSize: '12px', fontWeight: 500, color: 'var(--sf-text-secondary)' }}>
                  App Access Level
                </label>
                <select
                  id="edit-staff-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as 'Staff' | 'BranchManager' | 'Accountant')}
                  className={styles.selectInput}
                >
                  <option value="Staff">Workshop Staff (Orders &amp; Production)</option>
                  <option value="Accountant">Accountant (Payments &amp; Reconciliation)</option>
                  <option value="BranchManager">Workshop Manager (Full Shop Access)</option>
                </select>
                <p className={styles.hintText} style={{ marginTop: '2px' }}>
                  {ACCESS_ROLE_HINTS[editRole]}
                </p>
              </div>
            )}
            {editRole !== 'Accountant' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '14px' }}>
                <label htmlFor="edit-staff-specialty" style={{ fontSize: '12px', fontWeight: 500, color: 'var(--sf-text-secondary)' }}>
                  Workshop Specialty
                </label>
                <select
                  id="edit-staff-specialty"
                  value={editCraftRole}
                  onChange={(e) => setEditCraftRole(e.target.value as AtelierCraftRole)}
                  className={styles.selectInput}
                >
                  {availableCraftOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              className={styles.learnMoreLink}
              style={{ marginTop: '10px' }}
              onClick={() => setIsGuideOpen(true)}
            >
              <Symbol name="info" size={14} />
              <span>Learn about roles &amp; access levels</span>
            </button>
            <div className={styles.sheetActions} style={{ marginTop: '20px' }}>
              <Button variant="ghost" onClick={() => setSheetView('actions')}>Back</Button>
              <Button variant="primary" loading={savingEdit} onClick={handleSaveEdit}>Save</Button>
            </div>
          </div>
        )}

        {activeStaff && sheetView === 'payroll' && (
          <div className={styles.sheetBody}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '12px', fontWeight: 500, color: 'var(--sf-text-secondary)' }}>Payment Structure</label>
                <select
                  value={editPayrollType}
                  onChange={(e) => setEditPayrollType(e.target.value as User['payrollType'])}
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--sf-radius-md)',
                    border: '1px solid var(--sf-border-color)',
                    background: 'var(--sf-bg-surface)',
                    color: 'var(--sf-text-primary)',
                    fontSize: '15px'
                  }}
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
                    editPayrollType === 'salary' ? 'Weekly Amount' :
                      editPayrollType === 'piece_rate' ? 'Amount Per Garment' :
                        'Percentage (%)'
                  }
                  type="number"
                  placeholder={editPayrollType === 'percentage' ? 'e.g. 15' : 'e.g. 5000'}
                  value={editPayrollAmount}
                  onChange={(e) => setEditPayrollAmount(e.target.value)}
                />
              )}
            </div>

            <div className={styles.sheetActions} style={{ marginTop: '24px' }}>
              <Button variant="ghost" onClick={() => setSheetView('actions')}>Back</Button>
              <Button variant="primary" loading={savingEdit} onClick={handleSavePayroll}>Save</Button>
            </div>
          </div>
        )}

        {activeStaff && sheetView === 'password' && (
          <div className={styles.sheetBody} data-testid="staff-reset-password-sheet">
            {resetEmailSentTo ? (
              <>
                <p className={styles.hintText}>
                  We sent a password reset link to <strong>{resetEmailSentTo}</strong>. Once {activeStaff.name} clicks the link, they can choose a new password right away.
                </p>
                <Button variant="primary" onClick={closeStaffSheet}>Done</Button>
              </>
            ) : (
              <>
                <p className={styles.hintText}>
                  We&apos;ll email a secure password reset link to <strong>{activeStaff.email}</strong> so {activeStaff.name} can set a new password directly.
                </p>
                <div className={styles.sheetActions}>
                  <Button variant="ghost" onClick={() => setSheetView('actions')}>Back</Button>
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
      >
        {invitedStaff ? (
          <div className={styles.sheetBody} data-testid="staff-invited-confirmation">
            <p className={styles.hintText}>
              We sent a verification invite email to <strong>{invitedStaff.email}</strong> for <strong>{invitedStaff.name}</strong>.
            </p>
            <p className={styles.hintText}>
              Once they click the link in their inbox, their email will be verified and they will choose their own password to join {currentShop?.name || APP_CONFIG.name}.
            </p>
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
          <form onSubmit={handleAddStaff} className={styles.sheetBody}>
            <Input label="Full Name" placeholder="e.g. Chioma Eze" value={name} onChange={(e) => setName(e.target.value)} required />
            <Input label="Email Address" type="email" placeholder={`e.g. chioma@${APP_CONFIG.domain}`} value={email} onChange={(e) => setEmail(e.target.value)} required />
            <p className={styles.hintText} style={{ marginTop: '-4px' }}>
              We&apos;ll email them a secure verification link so they can set their own password.
            </p>
            {isBusiness ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label className={styles.label} htmlFor="new-staff-role">App Access Level</label>
                <select
                  id="new-staff-role"
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as 'Staff' | 'BranchManager' | 'Accountant')}
                  className={styles.selectInput}
                >
                  <option value="Staff">Workshop Staff (Orders &amp; Production)</option>
                  <option value="Accountant">Accountant (Payments &amp; Reconciliation)</option>
                  <option value="BranchManager">Workshop Manager (Full Shop Access)</option>
                </select>
                <p className={styles.hintText} style={{ marginTop: '2px' }}>
                  {ACCESS_ROLE_HINTS[newStaffRole]}
                </p>
              </div>
            ) : (
              <p className={styles.hintText} style={{ marginTop: '2px' }}>
                Pro includes flexible Workshop Staff access (revenue &amp; profit stay private). Upgrade to Business for Accountant &amp; Branch Manager roles.
              </p>
            )}
            {newStaffRole !== 'Accountant' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label className={styles.label} htmlFor="new-staff-specialty">
                  {isBusiness ? 'Workshop Specialty' : 'Role'}
                </label>
                <select
                  id="new-staff-specialty"
                  value={newStaffCraftRole}
                  onChange={(e) => setNewStaffCraftRole(e.target.value as AtelierCraftRole)}
                  className={styles.selectInput}
                >
                  {availableCraftOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {!isBusiness && (
                  <p className={styles.hintText} style={{ marginTop: '2px' }}>
                    Specialized craft roles (Cutter, Tailor, Embroiderer, Finisher, Storekeeper) unlock on Business.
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
            {addError && <p className={styles.errorText}>{addError}</p>}
            <Button type="submit" variant="primary" loading={addLoading}>Send Invite Email</Button>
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
              router.push(ROUTES.settingsBilling);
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
      />
    </PageLayout>
  );
}

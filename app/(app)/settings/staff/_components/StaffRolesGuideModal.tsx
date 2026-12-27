'use client';

import React, { useState } from 'react';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import Button from '@/components/ui/Button/Button';
import styles from './StaffRolesGuideModal.module.css';

interface StaffRolesGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  isBusiness?: boolean;
}

export default function StaffRolesGuideModal({
  isOpen,
  onClose,
  isBusiness = false,
}: StaffRolesGuideModalProps) {
  const [activeTab, setActiveTab] = useState<'access' | 'specialties'>('access');

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Roles & Access Guide" variant="modal">
      <div className={styles.container}>
        {/* Plan Context Strip */}
        <div className={styles.planStrip}>
          <span className={styles.planStripLabel}>
            {isBusiness
              ? 'Your Business plan unlocks all app permissions, specialized floor roles, and unlimited seats.'
              : 'Your Pro plan includes up to 3 staff (+ Owner) with Workshop Assistant, Front Desk, and Apprentice roles.'}
          </span>
        </div>

        {/* Tab Switcher */}
        <div className={styles.tabBar} role="tablist" aria-label="Roles guide sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'access'}
            className={`${styles.tabBtn} ${activeTab === 'access' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('access')}
          >
            <Symbol name="shield" size={16} />
            <span>App Permissions</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'specialties'}
            className={`${styles.tabBtn} ${activeTab === 'specialties' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('specialties')}
          >
            <Symbol name="content_cut" size={16} />
            <span>Workshop Floor Roles</span>
          </button>
        </div>

        {/* Tab 1: System App Access */}
        {activeTab === 'access' && (
          <div className={styles.sectionBody}>
            <p className={styles.leadText}>
              Control what each team member can view and edit when they log in. You can update any team member&apos;s role anytime.
            </p>

            <div className={styles.cardList}>
              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconOwner}`}>
                    <Symbol name="person" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Workshop Owner</h3>
                      <span className={styles.tierProBadge}>All Plans</span>
                    </div>
                    <span className={styles.accessBadge}>Full Business Control</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Total control of your workshop: revenue reports, cash reconciliation, client debt collections, staff roles, payroll, and billing.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconStaff}`}>
                    <Symbol name="content_cut" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Workshop Staff</h3>
                      <span className={styles.tierProBadge}>Included on Pro</span>
                    </div>
                    <span className={styles.accessBadge}>Orders, Measurements &amp; Production</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Built for tailors, apprentices, and front-desk assistants. Handles orders, measurements, cutting slips, and stage updates while keeping business earnings private.
                </p>
                <div className={styles.bulletList}>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>View measurements, posture notes, cutting slips, and production stages</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Front Desk role can log client payments on orders anytime (cannot void/delete payments)</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="close" size={14} className={styles.blockedIcon} />
                    <span>Hidden: Total shop revenue, profit margins, payroll, and billing</span>
                  </div>
                </div>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconAccountant}`}>
                    <Symbol name="payments" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Accountant</h3>
                      <span className={styles.tierBizBadge}>Business Plan</span>
                    </div>
                    <span className={styles.accessBadge}>Financials &amp; Cash Desk</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Dedicated finance access to record or void payments, reconcile daily cash registers, and follow up on outstanding client balances.
                </p>
                <div className={styles.bulletList}>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Log and manage cash, transfer, and POS payments plus daily closing</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="close" size={14} className={styles.blockedIcon} />
                    <span>Hidden: Editing garment patterns and cutting specs</span>
                  </div>
                </div>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconOwner}`}>
                    <Symbol name="shield" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Branch Manager</h3>
                      <span className={styles.tierBizBadge}>Business Plan</span>
                    </div>
                    <span className={styles.accessBadge}>Full Day-to-Day Shop Access</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Runs a workshop branch end-to-end across clients, orders, finances, and team operations without needing the Owner&apos;s login.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Workshop Floor Roles */}
        {activeTab === 'specialties' && (
          <div className={styles.sectionBody}>
            <p className={styles.leadText}>
              Tag each team member&apos;s floor role so cutting slips, fittings, and handoffs route to the right person.
            </p>

            <div className={styles.cardList}>
              <span className={styles.groupHeading}>Included on Pro &amp; Business</span>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconFrontDesk}`}>
                    <Symbol name="support_agent" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Front Desk / Shop Assistant</h3>
                      <span className={styles.tierProBadge}>Pro &amp; Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Intake, Payments &amp; Fittings</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Welcomes walk-in clients, captures measurements, schedules fittings, logs incoming deposits/balances on orders anytime, and sends WhatsApp updates.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconGeneral}`}>
                    <Symbol name="group" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Workshop Assistant</h3>
                      <span className={styles.tierProBadge}>Pro &amp; Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Orders, Measurements &amp; Progress</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Flexible all-around tailor or workshop helper who handles cutting slips, sewing tasks, and stage updates across assigned jobs.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconApprentice}`}>
                    <Symbol name="engineering" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Apprentice</h3>
                      <span className={styles.tierProBadge}>Pro &amp; Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Assigned Tasks &amp; Prep</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Assists senior tailors under supervision with fusing, chalk marks, hemming, pressing, and assigned tasks.
                </p>
              </div>

              <span className={styles.groupHeading}>Specialized Departments — Business Plan</span>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconCutter}`}>
                    <Symbol name="content_cut" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Cutter</h3>
                      <span className={styles.tierBizBadge}>Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Pattern &amp; Shears Queue</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Checks yardage, drafts patterns, and cuts fabric, lining, and canvas into ready-to-sew bundles.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconTailor}`}>
                    <Symbol name="precision_manufacturing" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Tailor / Machinist</h3>
                      <span className={styles.tierBizBadge}>Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Sewing &amp; Assembly</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Assembles cut bundles on industrial machines, builds collars, plackets, pockets, and handles fitting adjustments.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconEmbroiderer}`}>
                    <Symbol name="palette" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Beading &amp; Embroidery</h3>
                      <span className={styles.tierBizBadge}>Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Embroidery, Beading &amp; Stoning</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Handles Senator neck embroidery, Agbada chest motifs, monogramming, crystal stoning, and hand beading.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconFinisher}`}>
                    <Symbol name="check_circle" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Finisher / Presser</h3>
                      <span className={styles.tierBizBadge}>Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Quality &amp; Packaging</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Thread trimming, steam pressing, buttons, eyelets, suit-bag packaging, and final handover prep.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconStorekeeper}`}>
                    <Symbol name="inventory_2" size={20} />
                  </div>
                  <div className={styles.roleHeaderText}>
                    <div className={styles.roleTitleRow}>
                      <h3 className={styles.roleName}>Storekeeper / Inventory</h3>
                      <span className={styles.tierBizBadge}>Business</span>
                    </div>
                    <span className={styles.specialtyBadge}>Fabrics &amp; Supplies</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Tracks cloth bolts, linings, canvas, zippers, and thread stock, issuing materials and flagging low stock.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className={styles.footer}>
          <Button variant="primary" onClick={onClose} fullWidth>
            Got It
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}

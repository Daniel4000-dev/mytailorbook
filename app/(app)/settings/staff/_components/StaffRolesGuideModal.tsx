'use client';

import React, { useState } from 'react';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import Button from '@/components/ui/Button/Button';
import styles from './StaffRolesGuideModal.module.css';

interface StaffRolesGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function StaffRolesGuideModal({ isOpen, onClose }: StaffRolesGuideModalProps) {
  const [activeTab, setActiveTab] = useState<'access' | 'specialties'>('access');

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Roles & Access Guide" variant="modal">
      <div className={styles.container}>
        {/* Tab Switcher */}
        <div className={styles.tabBar}>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === 'access' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('access')}
          >
            <Symbol name="shield" size={16} />
            <span>App Permissions</span>
          </button>
          <button
            type="button"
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
              Control what each team member can view and do when they log into MyStitchBook.
            </p>

            <div className={styles.cardList}>
              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconOwner}`}>
                    <Symbol name="person" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Workshop Owner / Manager</h3>
                    <span className={styles.accessBadge}>Full Shop Access</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Total control of the entire business. Sees executive revenue reports, daily cash collections, customer debt tracking, staff payroll, and all workshop settings.
                </p>
                <div className={styles.bulletList}>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>View and export all financial reports and profits</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Set up staff accounts and manage weekly payroll</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Full editing of clients, styles, prices, and orders</span>
                  </div>
                </div>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconStaff}`}>
                    <Symbol name="content_cut" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Staff / Tailor</h3>
                    <span className={styles.accessBadge}>Workshop Floor Access</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Focused strictly on building garments. Tailors can see assigned orders, open cutting slips, and update production stages (Cutting, Sewing, Ready).
                </p>
                <div className={styles.bulletList}>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>View client measurements, posture notes, and cutting slips</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Progress assigned jobs through the production pipeline</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="close" size={14} className={styles.blockedIcon} />
                    <span>Hidden: Total revenue, profits, debt collections, and payroll</span>
                  </div>
                </div>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconAccountant}`}>
                    <Symbol name="payments" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Accountant</h3>
                    <span className={styles.accessBadge}>Financials &amp; Cash Desk</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Focused on incoming payments and client balances. Can record deposits, reconcile daily cash registers, and follow up on outstanding balances.
                </p>
                <div className={styles.bulletList}>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Record cash, transfer, and POS payments from clients</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="check" size={14} className={styles.checkIcon} />
                    <span>Review daily cash registers and debt collection lists</span>
                  </div>
                  <div className={styles.bulletItem}>
                    <Symbol name="close" size={14} className={styles.blockedIcon} />
                    <span>Hidden: Modifying garment patterns and cutting specs</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Workshop Floor Specialties */}
        {activeTab === 'specialties' && (
          <div className={styles.sectionBody}>
            <p className={styles.leadText}>
              Assign workshop specialties so the right team member is tagged on cutting slips and job queues.
            </p>

            <div className={styles.cardList}>
              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconCutter}`}>
                    <Symbol name="content_cut" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Cutter (Pattern &amp; Cutting)</h3>
                    <span className={styles.specialtyBadge}>Pattern Master</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Checks fabric yardage, inspects cloth weave, drafts patterns, and cuts the fabric, lining, and interfacing into a ready-to-sew bundle.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconTailor}`}>
                    <Symbol name="precision_manufacturing" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Tailor (Sewing &amp; Assembly)</h3>
                    <span className={styles.specialtyBadge}>Machinist</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Assembles the cut pieces on industrial sewing machines. Builds darts, collars, pockets, plackets, linings, and handles fitting adjustments.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconEmbroiderer}`}>
                    <Symbol name="palette" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Beading &amp; Embroidery Specialist</h3>
                    <span className={styles.specialtyBadge}>Embroidery &amp; Stoning</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Creates senator neck embroidery, computer stencils, crystal stoning, agbada chest motifs, monogramming, and hand beading before or after sewing.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconFinisher}`}>
                    <Symbol name="check_circle" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Finisher / Presser</h3>
                    <span className={styles.specialtyBadge}>Quality &amp; Delivery</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Performs thread trimming, final heavy steam pressing, button fixing, eyelets, packaging into suit bags, and delivery prep.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconApprentice}`}>
                    <Symbol name="engineering" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Apprentice / Trainee</h3>
                    <span className={styles.specialtyBadge}>Learning &amp; Prep</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Assists senior tailors under supervision. Prepares interfacing fusing, chalk marks, hemming, pocket bag ironing, and workshop errands.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconFrontDesk}`}>
                    <Symbol name="support_agent" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Front Desk / Client Coordinator</h3>
                    <span className={styles.specialtyBadge}>Client Intake &amp; Fittings</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Welcomes walk-in clients, records measurements, creates orders, schedules fitting appointments, and sends client updates on WhatsApp.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconStorekeeper}`}>
                    <Symbol name="inventory_2" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>Storekeeper / Inventory</h3>
                    <span className={styles.specialtyBadge}>Fabrics &amp; Supplies</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Tracks fabric bolts, linings, interfacing, buttons, zippers, and thread stock, issuing materials to cutters and flagging low stock.
                </p>
              </div>

              <div className={styles.roleCard}>
                <div className={styles.roleHeader}>
                  <div className={`${styles.iconWrap} ${styles.iconGeneral}`}>
                    <Symbol name="group" size={20} />
                  </div>
                  <div>
                    <h3 className={styles.roleName}>General Assistant</h3>
                    <span className={styles.specialtyBadge}>All Workshop Tasks</span>
                  </div>
                </div>
                <p className={styles.roleDesc}>
                  Multi-skilled workshop hand capable of stepping in across cutting, stitching, running errands, or assisting anywhere in the shop.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className={styles.footerWrap}>
          <Button variant="primary" onClick={onClose} fullWidth>
            Got It
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}


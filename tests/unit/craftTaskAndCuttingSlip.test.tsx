import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import CraftTaskCard from '@/app/(app)/production/_components/CraftTaskCard';
import CuttingSlipModal from '@/app/(app)/production/_components/CuttingSlipModal';
import { ToastProvider } from '@/contexts/ToastContext';
import type { Order, Customer, User } from '@/lib/types';

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    orders: [],
    customers: [],
    staffMembers: [
      { id: 'staff_1', uid: 'staff_1', name: 'Ibrahim Cutter', role: 'Staff' },
      { id: 'staff_2', uid: 'staff_2', name: 'Amina Embroiderer', role: 'Staff' },
    ],
    currentShop: { id: 'shop_1', name: 'Regal Stitches', currency: 'NGN' },
    updateOrder: vi.fn().mockResolvedValue(true),
  }),
  DataProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('CraftTaskCard & CuttingSlipModal Integration Suite', () => {
  afterEach(() => {
    cleanup();
  });

  const mockStaff: User[] = [
    { uid: 'staff_1', id: 'staff_1', name: 'Ibrahim Cutter', role: 'Staff', email: 'ibrahim@example.com', shopId: 'shop_1', orgId: 'org_1', createdAt: '2026-01-01' },
    { uid: 'staff_2', id: 'staff_2', name: 'Amina Embroiderer', role: 'Staff', email: 'amina@example.com', shopId: 'shop_1', orgId: 'org_1', createdAt: '2026-01-01' },
  ];

  // ── 1. RICH / FULL DATA STATE ──
  describe('State 1: Rich / Full Data', () => {
    const richOrder: Order = {
      id: 'ord_rich_1234',
      shopId: 'shop_1',
      customerId: 'cust_rich_1',
      customerName: 'Chief Emeka Okon',
      styleName: 'Executive 3-Piece Senator',
      orderDetails: 'Executive Senator [Fabric: Italian Cashmere 4 yds]',
      status: 'Cutting',
      priority: 'rush',
      materialSuppliedBy: 'shop',
      dueDate: '2026-12-15T00:00:00Z',
      assignedTo: 'staff_1',
      assignedToName: 'Ibrahim Cutter',
      totalBill: 120000,
      depositPaid: 80000,
      statusHistory: [{ from: 'Documented', to: 'Cutting', timestamp: '2026-11-20T10:00:00Z', changedBy: 'staff_1', changedByName: 'Ibrahim Cutter' }],
      measurements: {
        chest: 44,
        shoulder: 19.5,
        sleeveLength: 26,
        shortSleeve: 10.5,
        trouserLength: 42,
        shortTrouserLength: 23,
        kneeLength: 24,
        kneeCircumference: 18,
        headCircumference: 23,
      },
      craftTask: {
        required: true,
        type: 'embroidery',
        timing: 'before_assembly',
        assignedStaffId: 'staff_2',
        assignedStaffName: 'Amina Embroiderer',
        vendorName: 'Balogun Machine Works',
        vendorPhone: '08012345678',
        expectedReturnDate: '2026-12-05',
        threadOrColorCode: 'DMC Gold #3852',
        notes: 'Front placket and neck band embroidery motif',
        status: 'in_progress',
      },
      bundleChecklist: {
        fabricCut: true,
        liningCut: true,
        interfacingFused: true,
        trimmingsPrepared: true,
      },
      createdAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-20T10:00:00Z',
    };

    const richCustomer: Customer = {
      id: 'cust_rich_1',
      shopId: 'shop_1',
      fullName: 'Chief Emeka Okon',
      whatsappNumber: '2348012345678',
      gender: 'male',
      measurementNotes: 'Sloping left shoulder, prefers extra ease around stomach and knee.',
      createdAt: '2026-01-01T00:00:00Z',
    };

    it('mounts CraftTaskCard with complete craft task and displays all details', () => {
      const onUpdate = vi.fn();

      render(
        <ToastProvider>
          <CraftTaskCard
            order={richOrder}
            staffMembers={mockStaff}
            onUpdate={onUpdate}
            currency="NGN"
          />
        </ToastProvider>
      );

      // Verify card header and status pill
      expect(screen.getByText('Specialty Craft & Embroidery')).toBeTruthy();
      expect(screen.getAllByText(/With Artisan \/ Market/i).length).toBeGreaterThan(0);

      // Verify craft spec details
      expect(screen.getAllByText(/Computer Embroidery/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Before Sewing \(Flat Panels\)/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Amina Embroiderer/i).length).toBeGreaterThan(0);
      expect(screen.getByText('DMC Gold #3852')).toBeTruthy();
      expect(screen.getByText('Front placket and neck band embroidery motif')).toBeTruthy();

      // Action buttons
      expect(screen.getAllByText(/Mark Returned & Inspected/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/WhatsApp Balogun/i)).toBeTruthy();
      expect(screen.getByText('Edit Craft Spec')).toBeTruthy();
    });

    it('triggers status change callback when "Mark Returned & Inspected" is clicked', async () => {
      const onUpdate = vi.fn();

      render(
        <ToastProvider>
          <CraftTaskCard
            order={richOrder}
            staffMembers={mockStaff}
            onUpdate={onUpdate}
            currency="NGN"
          />
        </ToastProvider>
      );

      const markBtn = screen.getByRole('button', { name: /Mark Returned & Inspected/i });
      fireEvent.click(markBtn);

      await waitFor(() => {
        expect(onUpdate).toHaveBeenCalled();
        expect(onUpdate.mock.calls[0][0]).toMatchObject({
          required: true,
          status: 'completed',
        });
      });
    });

    it('mounts CuttingSlipModal with full bundle checklist, posture notes, and craft banner', () => {
      const onClose = vi.fn();

      render(
        <ToastProvider>
          <CuttingSlipModal
            isOpen={true}
            onClose={onClose}
            order={richOrder}
            customer={richCustomer}
          />
        </ToastProvider>
      );

      // Posture notes
      expect(screen.getByText('Posture & Fit Notes')).toBeTruthy();
      expect(screen.getByText(/Sloping left shoulder/i)).toBeTruthy();

      // Craft banner
      expect(screen.getByText('Specialty Craft Work Required')).toBeTruthy();
      expect(screen.getAllByText(/Before Sewing \(Flat Panels\)/i).length).toBeGreaterThan(0);

      // Bundle checklist (4 of 4 Ready)
      expect(screen.getByText('4 of 4 Ready')).toBeTruthy();
      expect(screen.getByText('1. Cloth Cut')).toBeTruthy();
      expect(screen.getByText('2. Lining Cut')).toBeTruthy();
      expect(screen.getByText('3. Interfacing Fused')).toBeTruthy();
      expect(screen.getByText('4. Trimmings Ready')).toBeTruthy();
    });
  });

  // ── 2. SPARSE / MINIMAL DATA STATE ──
  describe('State 2: Sparse / Minimal Data', () => {
    const minimalOrder: Order = {
      id: 'ord_min_5678',
      shopId: 'shop_1',
      customerId: 'cust_min_1',
      customerName: 'Walk-in Client',
      styleName: 'Shirt',
      orderDetails: 'Simple shirt',
      status: 'Cutting',
      priority: 'normal',
      materialSuppliedBy: 'customer',
      totalBill: 20000,
      depositPaid: 20000,
      statusHistory: [{ from: 'Documented', to: 'Cutting', timestamp: '2026-11-20T10:00:00Z', changedBy: 'staff_1', changedByName: 'Ibrahim Cutter' }],
      measurements: {},
      createdAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-20T10:00:00Z',
    };

    it('mounts CraftTaskCard in empty state and allows starting edit form', () => {
      const onUpdate = vi.fn();

      render(
        <ToastProvider>
          <CraftTaskCard
            order={minimalOrder}
            staffMembers={mockStaff}
            onUpdate={onUpdate}
            currency="NGN"
          />
        </ToastProvider>
      );

      expect(screen.getByText('No specialty craft work recorded')).toBeTruthy();
      const addBtn = screen.getByText('Add Craft Work');
      fireEvent.click(addBtn);

      // Verify form opens with options
      expect(screen.getAllByText(/Craft Type/i).length).toBeGreaterThan(0);
      expect(screen.getByText('Who is performing this work?')).toBeTruthy();
      expect(screen.getByText('Save Craft Details')).toBeTruthy();
    });

    it('mounts CuttingSlipModal with 0 of 4 Ready and no craft banner', () => {
      const onClose = vi.fn();

      render(
        <ToastProvider>
          <CuttingSlipModal
            isOpen={true}
            onClose={onClose}
            order={minimalOrder}
            customer={null}
          />
        </ToastProvider>
      );

      expect(screen.getByText('0 of 4 Ready')).toBeTruthy();
      expect(screen.queryByText('Specialty Craft Work Required')).toBeNull();
      expect(screen.queryByText('Posture & Fit Notes')).toBeNull();
    });
  });

  // ── 3. EDGE-CASE / CORRUPTED DATA STATE ──
  describe('State 3: Edge-Case / Corrupted Data', () => {
    const legacyOrder: Order = {
      id: 'ord_legacy_9999',
      shopId: 'shop_1',
      customerId: 'cust_edge_1',
      customerName: 'Anonymous',
      orderDetails:
        'Agbada [Fabric: Silk Damask] [Embellishment: Computer Embroidery | Timing: Before Sewing | Artisan: Mama Segun | Phone: 08099887766 | Status: With Artisan | Notes: Neck collar and chest]',
      status: 'Cutting',
      priority: 'urgent',
      materialSuppliedBy: 'customer',
      totalBill: 75000,
      depositPaid: 40000,
      statusHistory: [{ from: 'Documented', to: 'Cutting', timestamp: '2026-11-20T10:00:00Z', changedBy: 'staff_1', changedByName: 'Ibrahim Cutter' }],
      measurements: {
        chest: undefined as any,
        notes: 'Corrupted field notes',
      },
      createdAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-20T10:00:00Z',
    };

    it('parses legacy string tag seamlessly in CraftTaskCard without crashing', () => {
      const onUpdate = vi.fn();

      render(
        <ToastProvider>
          <CraftTaskCard
            order={legacyOrder}
            staffMembers={mockStaff}
            onUpdate={onUpdate}
            currency="NGN"
          />
        </ToastProvider>
      );

      // Verify it parsed Computer Embroidery from legacy tag
      expect(screen.getAllByText(/Computer Embroidery/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Mama Segun/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/With Artisan \/ Market/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Before Sewing \(Flat Panels\)/i).length).toBeGreaterThan(0);
    });

    it('renders CuttingSlipModal safely with corrupted measurements and legacy craft', () => {
      const onClose = vi.fn();

      render(
        <ToastProvider>
          <CuttingSlipModal
            isOpen={true}
            onClose={onClose}
            order={legacyOrder}
            customer={null}
          />
        </ToastProvider>
      );

      // Verifies craft banner is shown from parsed legacy tag
      expect(screen.getAllByText('Specialty Craft Work Required').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Before Sewing \(Flat Panels\)/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Mama Segun/i).length).toBeGreaterThan(0);
    });
  });
});

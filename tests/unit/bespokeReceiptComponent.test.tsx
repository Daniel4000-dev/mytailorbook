import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import React from 'react';
import { getWorkshopCrestDataUrl, loadShopLogoAsDataUrl, formatReceiptTimestamp } from '@/lib/receipt';
import ReceiptCard from '@/app/receipt/[orderId]/_components/ReceiptCard';
import type { Order, Customer, Shop } from '@/lib/types';

describe('Bespoke Receipt & OPay Styling Suite', () => {
  describe('Workshop Crest Monogram Generation (Fallback & Reliability)', () => {
    it('generates rich initials and valid SVG Data URL for multi-word workshop names', () => {
      const dataUrl = getWorkshopCrestDataUrl('Daniel Bespoke');
      expect(dataUrl).toContain('data:image/svg+xml;utf8,');
      expect(dataUrl).toContain('DB');
      expect(dataUrl).toContain('BESPOKE');
    });

    it('generates single-word or short shop initials for sparse shop data', () => {
      const dataUrl = getWorkshopCrestDataUrl('Olu');
      expect(dataUrl).toContain('data:image/svg+xml;utf8,');
      expect(dataUrl).toContain('OL');
    });

    it('handles edge-case and corrupted inputs gracefully without throwing', () => {
      expect(getWorkshopCrestDataUrl(null)).toContain('data:image/svg+xml;utf8,');
      expect(getWorkshopCrestDataUrl(undefined)).toContain('data:image/svg+xml;utf8,');
      expect(getWorkshopCrestDataUrl('')).toContain('data:image/svg+xml;utf8,');
      expect(getWorkshopCrestDataUrl('   ')).toContain('data:image/svg+xml;utf8,');
      expect(getWorkshopCrestDataUrl('Z')).toContain('data:image/svg+xml;utf8,');
    });
  });

  describe('OPay-Style Timestamp Formatting', () => {
    it('formats a rich Date into exact OPay receipt format with seconds', () => {
      const testDate = new Date('2026-11-24T12:22:23Z');
      const formatted = formatReceiptTimestamp(testDate);
      expect(formatted).toMatch(/Nov 24th, 2026/);
    });

    it('handles sparse inputs by defaulting to current time', () => {
      const formatted = formatReceiptTimestamp(null);
      expect(formatted).toBeTruthy();
      expect(typeof formatted).toBe('string');
    });

    it('handles edge-case corrupted date strings gracefully', () => {
      const formatted = formatReceiptTimestamp('invalid-date-string');
      expect(formatted).toBe('');
    });
  });

  describe('Shop Logo Data URL Preloading', () => {
    it('returns data URL immediately when logo is already base64', async () => {
      const input = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const output = await loadShopLogoAsDataUrl(input);
      expect(output).toBe(input);
    });

    it('handles empty logo URLs by returning empty string', async () => {
      const output = await loadShopLogoAsDataUrl('');
      expect(output).toBe('');
    });
  });

  describe('ReceiptCard Component Mount & Verification', () => {
    afterEach(() => {
      cleanup();
    });

    const richShop = {
      id: 'shop_001',
      slug: 'signature-bespoke',
      name: 'Signature Bespoke',
      currency: 'NGN',
      phone: '+2348012345678',
      address: 'Victoria Island, Lagos',
      ownerUid: 'uid_001',
      createdAt: '2026-01-01',
      orgId: 'org_001',
      isPrimary: true,
      logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    } as unknown as Shop;

    const richCustomer = {
      id: 'cust_001',
      shopId: 'shop_001',
      fullName: 'Daniel Oluwaseyi Adekunle',
      whatsappNumber: '+2348161234561',
      phone: '+2348161234561',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    } as unknown as Customer;

    const richOrder = {
      id: 'ord_12345678',
      shopId: 'shop_001',
      customerName: 'Daniel Oluwaseyi Adekunle',
      orderDetails: 'Midnight Navy 3-Piece Senator Suit with Gold Embroidery',
      totalBill: 120000,
      depositPaid: 80000,
      status: 'Sewing',
      priority: 'urgent',
      dueDate: '2026-12-15',
      createdAt: '2026-11-24T12:22:23Z',
      updatedAt: '2026-11-24T12:22:23Z',
      payments: [
        {
          id: 'pay_001',
          amount: 80000,
          recordedBy: 'uid_master',
          timestamp: '2026-11-24T12:22:23Z',
          recordedByName: 'Master Tailor Chidi',
        },
      ],
    } as unknown as Order;

    it('mounts and renders correctly under Rich / Full Data state', () => {
      render(
        <ReceiptCard
          order={richOrder}
          customer={richCustomer}
          shop={richShop}
          balanceOwed={40000}
          clientStageLabel="Tailoring & Stitching"
        />
      );

      // Verify header shop brand and receipt reference
      expect(screen.getAllByText('Signature Bespoke').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Order Receipt')).toBeDefined();
      expect(screen.getByText('#12345678')).toBeDefined();

      // Verify hero amount and deposit confirmation status
      expect(screen.getByText('Deposit Confirmed')).toBeDefined();

      // Verify key details
      expect(screen.getByText('Daniel Oluwaseyi Adekunle')).toBeDefined();
      expect(screen.getByText('Midnight Navy 3-Piece Senator Suit with Gold Embroidery')).toBeDefined();
      expect(screen.getByText('Tailoring & Stitching')).toBeDefined();

      // Verify payment history
      expect(screen.getByText('Payment History')).toBeDefined();
      expect(screen.getByText('Recorded by Master Tailor Chidi')).toBeDefined();

      // Verify clean MyStitchBook brand footer with real logo and no tracking/verified clutter
      expect(screen.getByText('MyStitchBook')).toBeDefined();
      const brandImg = screen.getByAltText('MyStitchBook') as HTMLImageElement;
      expect(brandImg.getAttribute('src')).toBe('/images/logo.png');
      expect(screen.queryByText('Verified Bespoke Receipt')).toBeNull();
      expect(screen.queryByText(/Official bespoke order/i)).toBeNull();
      expect(screen.queryByText(/Live tracking:/i)).toBeNull();
    });

    it('mounts and renders gracefully under Sparse / Minimal Data state', () => {
      const sparseOrder = {
        id: 'ord_sparse99',
        shopId: 'shop_sparse',
        customerName: 'Amina',
        orderDetails: 'Kaftan',
        totalBill: 35000,
        depositPaid: 35000,
        status: 'Delivered',
        priority: 'normal',
        createdAt: '2026-11-25T10:00:00Z',
        updatedAt: '2026-11-25T10:00:00Z',
      } as unknown as Order;

      const sparseShop = {
        id: 'shop_sparse',
        slug: 'amina-cuts',
        name: 'Amina Cuts',
        ownerUid: 'uid_sparse',
        createdAt: '2026-01-01',
        orgId: 'org_sparse',
        isPrimary: true,
      } as unknown as Shop;

      render(
        <ReceiptCard
          order={sparseOrder}
          customer={null}
          shop={sparseShop}
          balanceOwed={0}
          clientStageLabel="Completed & Received"
        />
      );

      expect(screen.getAllByText('Amina Cuts').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Payment Successful')).toBeDefined();
      expect(screen.getByText('₦0.00 · Settled')).toBeDefined();
      expect(screen.getAllByText('MyStitchBook').length).toBeGreaterThanOrEqual(1);
      // No payment history block rendered when order.payments is undefined
      expect(screen.queryByText('Payment History')).toBeNull();
    });

    it('mounts and renders without crashing under Edge-Case / Corrupted Data state', () => {
      const corruptedOrder = {
        id: 'ord_corrupt',
        shopId: 'shop_none',
        customerName: '',
        orderDetails: '',
        totalBill: 0,
        depositPaid: 0,
        status: 'Documented',
        priority: 'normal',
        createdAt: '',
        updatedAt: '',
      } as unknown as Order;

      render(
        <ReceiptCard
          order={corruptedOrder}
          customer={null}
          shop={null}
          balanceOwed={0}
          clientStageLabel="Order Confirmed"
        />
      );

      // Falls back to MyStitchBook default brand name
      expect(screen.getAllByText('MyStitchBook').length).toBeGreaterThan(0);
      expect(screen.getByText('Order Confirmed')).toBeDefined();
    });
  });
});

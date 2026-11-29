import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MeasurementAnatomy, {
  MALE_MEASUREMENT_POINTS,
  FEMALE_MEASUREMENT_POINTS,
} from '@/app/(app)/customers/_components/MeasurementAnatomy';
import {
  formatMeasurementsSummary,
  formatBlankMeasurementsTemplate,
} from '@/lib/formatters';
import { APP_CONFIG } from '@/lib/config';
import type { Customer } from '@/lib/types';

describe('Customer Measurements Augmentation & Sharing Integration Suite', () => {
  // ── 1. RICH / FULL DATA STATE ──
  describe('State 1: Rich / Full Data', () => {
    const richCustomer: Customer = {
      id: 'cust_rich_1',
      shopId: 'shop_1',
      fullName: 'Alhaji Aliko Bello',
      whatsappNumber: '2348031234567',
      gender: 'male',
      measurements: {
        neck: 17.5,
        shoulder: 20.0,
        chest: 44.0,
        stomach: 40.0,
        shortSleeve: 10.5,
        sleeveLength: 26.5,
        roundSleeve: 16.0,
        trouserLength: 43.0,
        shortTrouserLength: 24.0,
        thigh: 26.0,
        kneeLength: 24.5,
        kneeCircumference: 18.0,
        trouserBottom: 15.0,
        headCircumference: 23.0,
        capHeight: 5.5,
      },
      measurementNotes: 'Prefers 2-inch side slits on Senator tunic and loose knee circumference.',
      createdAt: '2026-01-01T00:00:00Z',
    };

    it('mounts MeasurementAnatomy and displays all augmented points under list view', () => {
      const onSelect = vi.fn();
      const onChange = vi.fn();

      const { container } = render(
        <MeasurementAnatomy
          gender="male"
          measurements={Object.fromEntries(
            Object.entries(richCustomer.measurements!).map(([k, v]) => [k, String(v)])
          )}
          onPointSelect={onSelect}
          onValueChange={onChange}
        />
      );

      // Verify categories exist
      expect(screen.getAllByText('Head & Upper Body').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Arms & Sleeves').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Lower Body & Trousers').length).toBeGreaterThanOrEqual(1);

      // Expand Arms & Sleeves
      const armsHeaders = screen.getAllByRole('button', { name: /Arms & Sleeves/i });
      fireEvent.click(armsHeaders[0]);

      // Verify augmented points are rendered
      expect(screen.getByText('Short Sleeve Length')).toBeDefined();
      expect(screen.getByText('Round Sleeve (Muscle)')).toBeDefined();

      // Expand Lower Body & Trousers
      const lowerHeaders = screen.getAllByRole('button', { name: /Lower Body & Trousers/i });
      fireEvent.click(lowerHeaders[0]);

      expect(screen.getByText('Waist to Knee')).toBeDefined();
      expect(screen.getByText('Round Knee')).toBeDefined();
      expect(screen.getByText('Shorts Length')).toBeDefined();
    });

    it('formats rich measurements into clean categorized WhatsApp/clipboard text', () => {
      const labels = Object.fromEntries(MALE_MEASUREMENT_POINTS.map((p) => [p.id, p.name]));
      const summary = formatMeasurementsSummary({
        customerName: richCustomer.fullName,
        gender: richCustomer.gender,
        measurements: richCustomer.measurements,
        notes: richCustomer.measurementNotes,
        labels,
      });

      expect(summary).toContain('*Measurements: Alhaji Aliko Bello*');
      expect(summary).toContain('*[Top & Body]*');
      expect(summary).toContain('• Cap / Hat Size: 23"');
      expect(summary).toContain('*[Arms & Sleeves]*');
      expect(summary).toContain('• Short Sleeve Length: 10.5"');
      expect(summary).toContain('*[Trousers & Skirt]*');
      expect(summary).toContain('• Waist to Knee: 24.5"');
      expect(summary).toContain('• Round Knee: 18"');
      expect(summary).toContain('*Notes:* Prefers 2-inch side slits on Senator tunic and loose knee circumference.');
    });

    it('generates a complete blank questionnaire template for remote customer dispatch', () => {
      const template = formatBlankMeasurementsTemplate({
        customerName: richCustomer.fullName,
        gender: 'male',
        shopName: 'Regal Bespoke Workshop',
      });

      expect(template).toContain('Hello Alhaji Aliko Bello! Please reply with your measurements below:');
      expect(template).toContain('*TOP & SHIRT:*');
      expect(template).toContain('6. Short Sleeve Length: ___');
      expect(template).toContain('7. Long Sleeve Length: ___');
      expect(template).toContain('12. Lap / Thigh Circumference: ___');
      expect(template).toContain('14. Waist to Knee: ___');
      expect(template).toContain('17. Cap / Hat Size (around forehead): ___');
      expect(template).toContain(`— Sent from Regal Bespoke Workshop via ${APP_CONFIG.name}`);
    });
  });

  // ── 2. SPARSE / MINIMAL DATA STATE ──
  describe('State 2: Sparse / Minimal Data', () => {
    const sparseCustomer: Customer = {
      id: 'cust_sparse_2',
      shopId: 'shop_1',
      fullName: 'Amina',
      whatsappNumber: '2348011112222',
      gender: 'female',
      measurements: {
        bust: 36.0,
      },
      createdAt: '2026-02-01T00:00:00Z',
    };

    it('mounts MeasurementAnatomy gracefully with only 1 measurement recorded', () => {
      const onSelect = vi.fn();

      render(
        <MeasurementAnatomy
          gender="female"
          measurements={{ bust: '36' }}
          onPointSelect={onSelect}
        />
      );

      // Verify category counts render gracefully
      expect(screen.getAllByText('Head & Upper Body').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Arms & Sleeves').length).toBeGreaterThanOrEqual(1);
    });

    it('formats summary with sparse data without breaking or throwing', () => {
      const labels = Object.fromEntries(FEMALE_MEASUREMENT_POINTS.map((p) => [p.id, p.name]));
      const summary = formatMeasurementsSummary({
        customerName: sparseCustomer.fullName,
        gender: sparseCustomer.gender,
        measurements: sparseCustomer.measurements,
        labels,
      });

      expect(summary).toContain('*Measurements: Amina*');
      expect(summary).toContain('• Bust: 36"');
      // No notes section when notes are undefined
      expect(summary).not.toContain('*Notes:*');
    });
  });

  // ── 3. EDGE-CASE / CORRUPTED DATA STATE ──
  describe('State 3: Edge-Case / Corrupted Data', () => {
    it('mounts MeasurementAnatomy with empty measurements without crashing', () => {
      const onSelect = vi.fn();

      render(
        <MeasurementAnatomy
          gender="male"
          measurements={{}}
          onPointSelect={onSelect}
        />
      );

      expect(screen.getAllByText('Head & Upper Body').length).toBeGreaterThanOrEqual(1);
    });

    it('formats summary with null/undefined customerName and empty records', () => {
      const summary = formatMeasurementsSummary({
        customerName: '',
        gender: undefined,
        measurements: {},
      });

      expect(summary).toContain('*Measurements: *');
      expect(summary).toContain('_No measurements recorded yet_');
    });

    it('formats blank template with missing customer name gracefully', () => {
      const template = formatBlankMeasurementsTemplate({
        customerName: '',
        gender: undefined,
      });

      expect(template).toContain('Hello! Please reply with your measurements below:');
      expect(template).toContain('*TOP & SHIRT:*');
    });
  });

  // ── 4. WAIST & STYLE MEASUREMENT PRESERVATION ──
  describe('State 4: Waist Coverage & Style Measurement Integrity', () => {
    it('verifies waist is firmly present in male and female anatomy definitions', () => {
      const maleWaist = MALE_MEASUREMENT_POINTS.find((p) => p.id === 'waist');
      const femaleWaist = FEMALE_MEASUREMENT_POINTS.find((p) => p.id === 'waist');

      expect(maleWaist).toBeDefined();
      expect(maleWaist?.name).toBe('Waist');

      expect(femaleWaist).toBeDefined();
      expect(femaleWaist?.name).toBe('Waist');
    });
  });
});

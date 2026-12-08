/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import MeasurementAnatomy, {
  MALE_MEASUREMENT_POINTS,
  FEMALE_MEASUREMENT_POINTS,
} from '@/app/(app)/customers/_components/MeasurementAnatomy';
import {
  STYLE_MEASUREMENTS,
  MEASUREMENT_LABELS,
  resolveMeasurementValue,
} from '@/lib/constants';
import { handleMeasurementGridKeyDown } from '@/lib/measurementKeyboardNav';

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockMannequin = () => <div data-testid="mock-mannequin" />;
    return MockMannequin;
  },
}));

describe('Measurement Deduplication, Kaftan Length & PC Keyboard Navigation', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('Canonical Measurement Catalog & Kaftan Spec', () => {
    it('removes retired duplicate keys from both male and female Customer Profile catalogs', () => {
      const retiredKeys = [
        'thighCircumference',
        'kneeCircumference',
        'bicep',
        'ankle',
        'outseam',
        'napeToWaist',
        'shoulderToWaist',
      ];

      const maleIds = MALE_MEASUREMENT_POINTS.map((p) => p.id);
      const femaleIds = FEMALE_MEASUREMENT_POINTS.map((p) => p.id);

      for (const retired of retiredKeys) {
        expect(maleIds).not.toContain(retired);
        expect(femaleIds).not.toContain(retired);
      }

      // Intuitive canonical labels retained
      expect(maleIds).toContain('thigh');
      expect(maleIds).toContain('knee');
      expect(maleIds).toContain('roundSleeve');
      expect(maleIds).toContain('trouserBottom');
      expect(maleIds).toContain('kaftanLength');
      expect(femaleIds).toContain('backLength');
      expect(femaleIds).toContain('halfLength');
      expect(femaleIds).toContain('kaftanLength');

      expect(MEASUREMENT_LABELS.kaftanLength).toBe('Kaftan Length');
      expect(MEASUREMENT_LABELS.knee).toBe('Round Knee');
    });

    it('uses dedicated kaftanLength on Kaftan style template without altering Shirt', () => {
      const kaftanKeys = STYLE_MEASUREMENTS.Kaftan.points.map((p) => p.key);
      const shirtKeys = STYLE_MEASUREMENTS.Shirt.points.map((p) => p.key);

      expect(kaftanKeys).toContain('kaftanLength');
      expect(kaftanKeys).not.toContain('shirtLength');
      expect(shirtKeys).toContain('shirtLength');
      expect(shirtKeys).not.toContain('kaftanLength');
    });

    it('resolves legacy production alias keys seamlessly without losing data', () => {
      const legacyRecord = {
        thighCircumference: '24',
        kneeCircumference: '16.5',
        bicep: '14',
        ankle: '13',
        outseam: '41',
        napeToWaist: '17',
        shoulderToWaist: '16',
        armLength: '25',
      };

      expect(resolveMeasurementValue(legacyRecord, 'thigh')).toBe('24');
      expect(resolveMeasurementValue(legacyRecord, 'knee')).toBe('16.5');
      expect(resolveMeasurementValue(legacyRecord, 'roundSleeve')).toBe('14');
      expect(resolveMeasurementValue(legacyRecord, 'trouserBottom')).toBe('13');
      expect(resolveMeasurementValue(legacyRecord, 'trouserLength')).toBe('41');
      expect(resolveMeasurementValue(legacyRecord, 'backLength')).toBe('17');
      expect(resolveMeasurementValue(legacyRecord, 'halfLength')).toBe('16');
      expect(resolveMeasurementValue(legacyRecord, 'sleeveLength')).toBe('25');

      // Direct canonical value takes precedence over legacy alias
      expect(
        resolveMeasurementValue({ thigh: '25.5', thighCircumference: '24' }, 'thigh')
      ).toBe('25.5');

      // Kaftan length does NOT silently copy shirtLength on raw profile resolution
      expect(resolveMeasurementValue({ shirtLength: '31' }, 'kaftanLength')).toBeUndefined();
    });
  });

  describe('MeasurementAnatomy Component Mount Integration (Rich, Sparse, Edge-Case)', () => {
    it('Rich Data: renders canonical labels, Kaftan Length, and supports keyboard arrow/Enter navigation', () => {
      const onValueChange = vi.fn();
      const onValueBlur = vi.fn();

      render(
        <MeasurementAnatomy
          gender="male"
          measurements={{
            neck: '16',
            shoulder: '18.5',
            chest: '42',
            waist: '36',
            shirtLength: '31',
            kaftanLength: '44',
            thigh: '24',
            knee: '16',
          }}
          onPointSelect={vi.fn()}
          onValueChange={onValueChange}
          onValueBlur={onValueBlur}
        />
      );

      // Expand "Lengths & Spans" and "Lower Body & Trousers"
      fireEvent.click(screen.getByRole('button', { name: /Lengths & Spans/i }));
      fireEvent.click(screen.getByRole('button', { name: /Lower Body & Trousers/i }));

      const shirtInput = screen.getByLabelText('Shirt / Top Length') as HTMLInputElement;
      const kaftanInput = screen.getByLabelText('Kaftan Length') as HTMLInputElement;
      const backInput = screen.getByLabelText('Back Length') as HTMLInputElement;

      expect(shirtInput.value).toBe('31');
      expect(kaftanInput.value).toBe('44');

      // Retired duplicate labels must not be rendered
      expect(screen.queryByLabelText('Round Thigh (Lap)')).toBeNull();
      expect(screen.queryByLabelText('Knee Circumference')).toBeNull();
      expect(screen.getByLabelText('Thigh (Lap)')).toBeTruthy();
      expect(screen.getByLabelText('Round Knee')).toBeTruthy();

      // ArrowRight at end of value moves focus to next input (Kaftan Length)
      shirtInput.focus();
      shirtInput.setSelectionRange(shirtInput.value.length, shirtInput.value.length);
      fireEvent.keyDown(shirtInput, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(kaftanInput);

      // ArrowLeft at start of value moves focus back to Shirt / Top Length
      kaftanInput.setSelectionRange(0, 0);
      fireEvent.keyDown(kaftanInput, { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(shirtInput);

      // ArrowDown jumps one row (2 cols fallback in happy-dom: index 0 -> index 2 = Back Length)
      fireEvent.keyDown(shirtInput, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(backInput);

      // ArrowUp jumps back one row (index 2 -> index 0 = Shirt / Top Length)
      fireEvent.keyDown(backInput, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(shirtInput);

      // Enter advances to next field
      fireEvent.keyDown(shirtInput, { key: 'Enter' });
      expect(document.activeElement).toBe(kaftanInput);

      // Value editing callbacks fire properly
      fireEvent.change(kaftanInput, { target: { value: '45' } });
      expect(onValueChange).toHaveBeenCalledWith('kaftanLength', '45');
    });

    it('Sparse Data: mounts cleanly with empty measurements and 0 saved count', () => {
      render(
        <MeasurementAnatomy
          gender="female"
          measurements={{}}
          onPointSelect={vi.fn()}
        />
      );

      expect(screen.getByText(`/${FEMALE_MEASUREMENT_POINTS.length} saved`)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: /Lengths & Spans/i }));
      const kaftanInput = screen.getByLabelText('Kaftan Length') as HTMLInputElement;
      expect(kaftanInput.value).toBe('');
    });

    it('Edge-Case / Legacy Prod Data: hydrates retired alias keys into canonical fields without crashing', () => {
      render(
        <MeasurementAnatomy
          gender="male"
          measurements={{
            thighCircumference: '23.5',
            kneeCircumference: '15.5',
            bicep: '14',
            ankle: '12.5',
            outseam: '40',
            weirdUnknownKey: '999',
          }}
          onPointSelect={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Arms & Sleeves/i }));
      fireEvent.click(screen.getByRole('button', { name: /Lower Body & Trousers/i }));

      expect((screen.getByLabelText('Round Sleeve (Muscle)') as HTMLInputElement).value).toBe('14');
      expect((screen.getByLabelText('Thigh (Lap)') as HTMLInputElement).value).toBe('23.5');
      expect((screen.getByLabelText('Round Knee') as HTMLInputElement).value).toBe('15.5');
      expect((screen.getByLabelText('Trouser Bottom / Opening') as HTMLInputElement).value).toBe('12.5');
      expect((screen.getByLabelText('Trouser Length') as HTMLInputElement).value).toBe('40');
    });
  });

  describe('handleMeasurementGridKeyDown Boundary Behavior', () => {
    it('does not hijack ArrowLeft/ArrowRight while cursor is in the middle of digits', () => {
      const a = document.createElement('input');
      const b = document.createElement('input');
      a.value = '42.5';
      b.value = '36';
      document.body.appendChild(a);
      document.body.appendChild(b);

      a.focus();
      a.setSelectionRange(2, 2); // middle of "42.5"

      const preventDefault = vi.fn();
      handleMeasurementGridKeyDown(
        {
          key: 'ArrowRight',
          currentTarget: a,
          preventDefault,
        } as unknown as React.KeyboardEvent<HTMLInputElement>,
        { getInputs: () => [a, b], currentIndex: 0 }
      );

      expect(preventDefault).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(a);

      a.remove();
      b.remove();
    });
  });
});


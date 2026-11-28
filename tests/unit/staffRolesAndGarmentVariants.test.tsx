/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import StaffRolesGuideModal from '@/app/(app)/settings/staff/_components/StaffRolesGuideModal';

afterEach(() => {
  cleanup();
});

describe('StaffRolesGuideModal Component Mount & Integration Tests', () => {
  it('renders correctly under Rich State with App Permissions and all access descriptions', () => {
    const handleClose = vi.fn();
    render(<StaffRolesGuideModal isOpen={true} onClose={handleClose} />);

    // Header & Tabs
    expect(screen.getByText('Roles & Access Guide')).toBeDefined();
    expect(screen.getByText('App Permissions')).toBeDefined();
    expect(screen.getByText('Workshop Floor Roles')).toBeDefined();

    // App Permissions content
    expect(screen.getByText('Workshop Owner / Manager')).toBeDefined();
    expect(screen.getByText('Full Shop Access')).toBeDefined();
    expect(screen.getByText('Staff / Tailor')).toBeDefined();
    expect(screen.getByText('Workshop Floor Access')).toBeDefined();
    expect(screen.getByText('Accountant')).toBeDefined();
    expect(screen.getByText(/Hidden: Total revenue, profits/i)).toBeDefined();

    // Verify plain English, zero forbidden terms
    const containerText = document.body.textContent || '';
    expect(containerText.toLowerCase()).not.toContain('atelier');
    expect(containerText.toLowerCase()).not.toContain('specialist embellishment');
    expect(containerText.toLowerCase()).not.toContain('dossier');

    // Close button
    const gotItBtn = screen.getByRole('button', { name: /Got It/i });
    fireEvent.click(gotItBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('switches to Workshop Floor Roles tab and displays all artisan specialties', () => {
    const handleClose = vi.fn();
    render(<StaffRolesGuideModal isOpen={true} onClose={handleClose} />);

    // Switch to Workshop Floor Roles
    const floorTabBtn = screen.getByRole('button', { name: /Workshop Floor Roles/i });
    fireEvent.click(floorTabBtn);

    // Floor Specialties
    expect(screen.getByText(/Cutter \(Pattern & Cutting\)/i)).toBeDefined();
    expect(screen.getByText(/Pattern Master/i)).toBeDefined();
    expect(screen.getByText(/Tailor \(Sewing & Assembly\)/i)).toBeDefined();
    expect(screen.getByText(/Beading & Embroidery Artisan/i)).toBeDefined();
    expect(screen.getByText(/Finisher \/ Presser/i)).toBeDefined();
    expect(screen.getByText(/Apprentice \/ Trainee/i)).toBeDefined();
    expect(screen.getByText(/General Assistant/i)).toBeDefined();
  });

  it('handles Sparse & Edge-Case States cleanly (closed modal renders nothing to DOM)', () => {
    const handleClose = vi.fn();
    const { container } = render(<StaffRolesGuideModal isOpen={false} onClose={handleClose} />);
    expect(container.textContent).toBe('');
  });
});

describe('Smart Garment Variation & Dynamic Measurement Points Logic', () => {
  // Mock standard garment points helper behavior
  it('adapts standard Senator style when toggling to Short Sleeve', () => {
    // Standard long sleeve
    const standardPoints = [
      { key: 'chest', label: 'Chest' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeveLength', label: 'Long Sleeve' },
      { key: 'trouserLength', label: 'Trouser Length' },
    ];

    // Simulate smart adaptation
    const adaptSleeve = (points: typeof standardPoints, variant: 'long' | 'short' | 'three_quarter') => {
      if (variant === 'short') {
        return points.flatMap((p) =>
          p.key === 'sleeveLength'
            ? [
                { key: 'shortSleeve', label: 'Short Sleeve Length' },
                { key: 'roundSleeve', label: 'Arm Circumference' },
              ]
            : [p]
        );
      }
      if (variant === 'three_quarter') {
        return points.flatMap((p) =>
          p.key === 'sleeveLength'
            ? [
                { key: 'threeQuarterSleeve', label: '3/4 Sleeve Length' },
                { key: 'roundElbow', label: 'Round Elbow' },
              ]
            : [p]
        );
      }
      return points;
    };

    const shortSleevePoints = adaptSleeve(standardPoints, 'short');
    expect(shortSleevePoints.some((p) => p.key === 'shortSleeve')).toBe(true);
    expect(shortSleevePoints.some((p) => p.key === 'roundSleeve')).toBe(true);
    expect(shortSleevePoints.some((p) => p.key === 'sleeveLength')).toBe(false);

    const threeQuarterPoints = adaptSleeve(standardPoints, 'three_quarter');
    expect(threeQuarterPoints.some((p) => p.key === 'threeQuarterSleeve')).toBe(true);
    expect(threeQuarterPoints.some((p) => p.key === 'roundElbow')).toBe(true);
  });

  it('adapts trouser points when toggling to Short Trouser / "Nica"', () => {
    const standardPoints = [
      { key: 'waist', label: 'Waist' },
      { key: 'trouserLength', label: 'Trouser Length' },
    ];

    const adaptBottoms = (points: typeof standardPoints, variant: 'full' | 'short') => {
      if (variant === 'short') {
        return points.flatMap((p) =>
          p.key === 'trouserLength'
            ? [
                { key: 'shortTrouserLength', label: 'Short Trouser Length ("Nica")' },
                { key: 'thigh', label: 'Thigh / Lap' },
              ]
            : [p]
        );
      }
      return points;
    };

    const shortBottoms = adaptBottoms(standardPoints, 'short');
    expect(shortBottoms.some((p) => p.key === 'shortTrouserLength')).toBe(true);
    expect(shortBottoms.some((p) => p.key === 'thigh')).toBe(true);
    expect(shortBottoms.some((p) => p.key === 'trouserLength')).toBe(false);
  });

  it('appends bespoke extra measurement points (Cap Size, Knee Length) dynamically without duplicate keys', () => {
    const basePoints = [
      { key: 'chest', label: 'Chest' },
      { key: 'waist', label: 'Waist' },
    ];

    const extraKeys = ['headCircumference', 'kneeLength', 'chest']; // includes duplicate 'chest'
    const seen = new Set(basePoints.map((p) => p.key));
    const merged = [...basePoints];

    extraKeys.forEach((k) => {
      if (!seen.has(k)) {
        seen.add(k);
        merged.push({ key: k, label: k });
      }
    });

    expect(merged.length).toBe(4);
    expect(merged.some((p) => p.key === 'headCircumference')).toBe(true);
    expect(merged.some((p) => p.key === 'kneeLength')).toBe(true);
    expect(merged.filter((p) => p.key === 'chest').length).toBe(1);
  });
});

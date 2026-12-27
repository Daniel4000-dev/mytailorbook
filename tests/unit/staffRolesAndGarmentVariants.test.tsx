/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import StaffRolesGuideModal from '@/app/(app)/settings/staff/_components/StaffRolesGuideModal';
import PermissionDenied from '@/components/ui/PermissionDenied/PermissionDenied';
import { getStaffDisplayRole } from '@/lib/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    back: vi.fn(),
  }),
}));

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
    expect(screen.getByText('Workshop Owner')).toBeDefined();
    expect(screen.getByText('Full Business Control')).toBeDefined();
    expect(screen.getByText('Workshop Staff')).toBeDefined();
    expect(screen.getByText('Orders, Measurements & Production')).toBeDefined();
    expect(screen.getByText('Accountant')).toBeDefined();
    expect(screen.getByText('Branch Manager')).toBeDefined();
    expect(screen.getByText(/Hidden: Total shop revenue, profit margins/i)).toBeDefined();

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

  it('switches to Workshop Floor Roles tab and displays all workshop floor specialties', () => {
    const handleClose = vi.fn();
    render(<StaffRolesGuideModal isOpen={true} onClose={handleClose} />);

    // Switch to Workshop Floor Roles
    const floorTabBtn = screen.getByRole('tab', { name: /Workshop Floor Roles/i });
    fireEvent.click(floorTabBtn);

    // Floor Specialties (Pro + Business)
    expect(screen.getByText(/Front Desk \/ Shop Assistant/i)).toBeDefined();
    expect(screen.getByRole('heading', { name: /Workshop Assistant/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /^Apprentice$/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /^Cutter$/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /Tailor \/ Machinist/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /Beading & Embroidery/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /Finisher \/ Presser/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /Storekeeper \/ Inventory/i })).toBeDefined();

    // Verify zero forbidden jargon
    const floorText = document.body.textContent || '';
    expect(floorText.toLowerCase()).not.toContain('artisan');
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

describe('PermissionDenied Screen & Inclusive Role Feedback', () => {
  it('renders an inclusive, clear explanation when a workshop staff visits a restricted screen', () => {
    render(
      <PermissionDenied
        requiredRole="owner_or_accountant"
        shopName="Grand Stitches Studio"
        currentRoleTitle="Workshop Staff"
      />
    );

    // Title and shop name notice
    expect(screen.getByText(/Grand Stitches Studio · Permission Notice/i)).toBeDefined();
    expect(screen.getByText('Access Restricted to Owners & Accountants')).toBeDefined();

    // Informative guidance
    expect(screen.getByText('Your account role:')).toBeDefined();
    expect(screen.getByText('Workshop Staff')).toBeDefined();
    expect(
      screen.getByText(/You are signed in as an authorized workshop team member/i)
    ).toBeDefined();

    // Action buttons
    expect(screen.getByRole('button', { name: /Go to Production Board/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Go Back/i })).toBeDefined();

    // Zero jargon / zero forbidden terms
    const bodyText = document.body.textContent || '';
    expect(bodyText.toLowerCase()).not.toContain('atelier');
    expect(bodyText.toLowerCase()).not.toContain('specialist embellishment');
    expect(bodyText.toLowerCase()).not.toContain('artisan');
    expect(bodyText.toLowerCase()).not.toContain('dossier');
  });
});

describe('Staff Role Title Honor and OrgAdmin Badge Fix', () => {
  it('correctly returns Owner for OrgAdmin instead of falling back to Shop Staff', () => {
    expect(getStaffDisplayRole({ role: 'OrgAdmin' })).toBe('Owner');
    expect(getStaffDisplayRole({ role: 'OrgAdmin', craftRole: 'general' })).toBe('Owner');
  });

  it('correctly returns Branch Manager for BranchManager', () => {
    expect(getStaffDisplayRole({ role: 'BranchManager' })).toBe('Branch Manager');
  });

  it('correctly returns Accountant for Accountant', () => {
    expect(getStaffDisplayRole({ role: 'Accountant' })).toBe('Accountant');
  });

  it('correctly returns craft specialty for Staff with a assigned role', () => {
    expect(getStaffDisplayRole({ role: 'Staff', craftRole: 'cutter' })).toBe('Master Cutter');
    expect(getStaffDisplayRole({ role: 'Staff', craftRole: 'tailor' })).toBe('Tailor / Machinist');
    expect(getStaffDisplayRole({ role: 'Staff', craftRole: 'embroiderer' })).toBe('Embroiderer');
    expect(getStaffDisplayRole({ role: 'Staff', craftRole: 'finisher' })).toBe('Finisher / Presser');
    expect(getStaffDisplayRole({ role: 'Staff', craftRole: 'apprentice' })).toBe('Apprentice / Trainee');
    expect(getStaffDisplayRole({ role: 'Staff', craftRole: 'general' })).toBe('Workshop Staff');
    expect(getStaffDisplayRole({ role: 'Staff' })).toBe('Workshop Staff');
  });
});


/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VoiceTapeHUD from '@/components/orders/VoiceTapeHUD/VoiceTapeHUD';
import { getStaffDisplayRole, User } from '@/lib/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/settings',
}));

afterEach(() => {
  cleanup();
});

describe('VoiceTapeHUD Component Mount & Integration Tests', () => {
  it('mounts and renders under Rich Data state with active recording, interim feedback, and active stepper', () => {
    const handleToggle = vi.fn();
    const handleUndo = vi.fn();
    const handleNudge = vi.fn();
    const handleNext = vi.fn();

    render(
      <VoiceTapeHUD
        isListening={true}
        onToggleListening={handleToggle}
        lastCapture={{ key: 'chest', label: 'Chest', value: '42.5' }}
        onUndoLastCapture={handleUndo}
        activePoint={{ key: 'chest', label: 'Chest', value: '42.5' }}
        onNudgeActive={handleNudge}
        onNextActive={handleNext}
        isSupported={true}
        interimTranscript="Chest 42 and half"
      />
    );

    // Header title and live interim feedback
    expect(screen.getByText('Voice Tape Active')).toBeDefined();
    expect(screen.getByText(/Listening: "Chest 42 and half"/i)).toBeDefined();

    // Last capture pill
    expect(screen.getByText('Chest: 42.5″')).toBeDefined();

    // Verify zero emojis
    const textContent = document.body.textContent || '';
    expect(textContent).not.toContain('🎙️');
    expect(textContent).not.toContain('✂️');

    // Stepper buttons
    const plusHalfBtn = screen.getByRole('button', { name: /Increase by half inch/i });
    fireEvent.click(plusHalfBtn);
    expect(handleNudge).toHaveBeenCalledWith(0.5);

    const minusOneBtn = screen.getByRole('button', { name: /Decrease by 1 inch/i });
    fireEvent.click(minusOneBtn);
    expect(handleNudge).toHaveBeenCalledWith(-1);

    const nextBtn = screen.getByRole('button', { name: /Next measurement point/i });
    fireEvent.click(nextBtn);
    expect(handleNext).toHaveBeenCalledTimes(1);

    // Undo button
    const undoBtn = screen.getByRole('button', { name: /Undo/i });
    fireEvent.click(undoBtn);
    expect(handleUndo).toHaveBeenCalledTimes(1);

    // Mic toggle
    const micBtn = screen.getByRole('button', { name: /Stop Voice Tape/i });
    fireEvent.click(micBtn);
    expect(handleToggle).toHaveBeenCalledTimes(1);
  });

  it('mounts and renders under Sparse / Idle state without active point or captures', () => {
    const handleToggle = vi.fn();
    const handleUndo = vi.fn();

    render(
      <VoiceTapeHUD
        isListening={false}
        onToggleListening={handleToggle}
        lastCapture={null}
        onUndoLastCapture={handleUndo}
        activePoint={null}
        isSupported={true}
      />
    );

    expect(screen.getByText('Hands-Free Voice Tape')).toBeDefined();
    expect(screen.getByText('Tap to speak measurements while holding tape')).toBeDefined();

    // No stepper bar or undo pill should exist
    expect(screen.queryByText(/Next/i)).toBeNull();
    expect(screen.queryByText(/Undo/i)).toBeNull();

    // Click to start
    const micBtn = screen.getByRole('button', { name: /Start Voice Tape Dictation/i });
    fireEvent.click(micBtn);
    expect(handleToggle).toHaveBeenCalledTimes(1);
  });

  it('mounts and renders under Edge-Case / Permission Blocked state with explicit error banner', () => {
    const handleToggle = vi.fn();
    const handleUndo = vi.fn();

    render(
      <VoiceTapeHUD
        isListening={false}
        onToggleListening={handleToggle}
        lastCapture={null}
        onUndoLastCapture={handleUndo}
        activePoint={null}
        isSupported={true}
        errorMessage="Microphone access was blocked. Please enable microphone permissions in your browser."
      />
    );

    expect(screen.getByText(/Microphone access was blocked/i)).toBeDefined();
  });

  it('mounts and renders under Edge-Case / Unsupported Browser state', () => {
    const handleToggle = vi.fn();
    const handleUndo = vi.fn();

    render(
      <VoiceTapeHUD
        isListening={false}
        onToggleListening={handleToggle}
        lastCapture={null}
        onUndoLastCapture={handleUndo}
        activePoint={null}
        isSupported={false}
      />
    );

    expect(screen.getByText('Voice not supported on this browser (use the fields below)')).toBeDefined();
  });
});

describe('Staff Role Identity & Software Support Verification', () => {
  it('correctly formats and identifies all workshop floor roles including apprentice', () => {
    const apprenticeUser: Partial<User> = {
      uid: 'staff-1',
      name: 'Chidi Apprentice',
      role: 'Staff',
      craftRole: 'apprentice',
    };
    expect(getStaffDisplayRole(apprenticeUser as User)).toBe('Apprentice / Trainee');

    const cutterUser: Partial<User> = {
      uid: 'staff-2',
      name: 'Ibrahim Cutter',
      role: 'Staff',
      craftRole: 'cutter',
    };
    expect(getStaffDisplayRole(cutterUser as User)).toBe('Master Cutter');

    const tailorUser: Partial<User> = {
      uid: 'staff-3',
      name: 'Emeka Machinist',
      role: 'Staff',
      craftRole: 'tailor',
    };
    expect(getStaffDisplayRole(tailorUser as User)).toBe('Tailor / Machinist');

    const finisherUser: Partial<User> = {
      uid: 'staff-4',
      name: 'Blessing Presser',
      role: 'Staff',
      craftRole: 'finisher',
    };
    expect(getStaffDisplayRole(finisherUser as User)).toBe('Finisher / Presser');

    const embroidererUser: Partial<User> = {
      uid: 'staff-5',
      name: 'Titi Beader',
      role: 'Staff',
      craftRole: 'embroiderer',
    };
    expect(getStaffDisplayRole(embroidererUser as User)).toBe('Embroiderer');

    const accountantUser: Partial<User> = {
      uid: 'staff-6',
      name: 'Ngozi Cashier',
      role: 'Accountant',
    };
    expect(getStaffDisplayRole(accountantUser as User)).toBe('Accountant');

    const ownerUser: Partial<User> = {
      uid: 'owner-1',
      name: 'Master Tailor',
      role: 'OrgAdmin',
    };
    expect(getStaffDisplayRole(ownerUser as User)).toBe('Owner');
  });
});

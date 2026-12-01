/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import CraftSpark from '@/components/ui/CraftSpark/CraftSpark';
import { FEATURE_FLAGS } from '@/lib/featureFlags';

afterEach(() => {
  cleanup();
});

describe('Tailor Circle Suspension Guard', () => {
  it('keeps FEATURE_FLAGS.tailorCircle disabled', () => {
    expect(FEATURE_FLAGS.tailorCircle).toBe(false);
  });

  it('CraftSpark shows the streak milestone but NEVER renders Pod Synced while Tailor Circle is suspended', () => {
    render(<CraftSpark />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent('atelier-craft-spark', {
          detail: {
            xpAwarded: 0,
            streakCurrent: 15,
            streakBumped: true,
            buddySynced: true,
            buddyStreakCount: 15,
          },
        })
      );
    });

    expect(screen.getByText('15d Streak')).toBeDefined();
    expect(screen.queryByText(/Pod Synced/i)).toBeNull();
  });
});


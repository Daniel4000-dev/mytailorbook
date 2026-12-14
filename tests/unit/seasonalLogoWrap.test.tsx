// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { getActiveSeasonalAccent } from '@/lib/seasonalTheme';
import SeasonalLogoWrap from '@/components/ui/SeasonalLogoWrap/SeasonalLogoWrap';

describe('SeasonalLogoWrap & Seasonal Theme Registry', () => {
  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich / Festive Window): auto-activates Christmas cap during Dec 1-27 and preserves wrapped click handler', () => {
    const onLogoClick = vi.fn();
    expect(getActiveSeasonalAccent(new Date('2026-12-14T12:00:00Z'), 'auto')).toBe('christmas');

    const { container } = render(
      <button type="button" onClick={onLogoClick} aria-label="Shop Profile & Settings">
        <SeasonalLogoWrap size="md" now={new Date('2026-12-14T12:00:00Z')} accent="auto">
          <span data-testid="brand-icon">Logo</span>
        </SeasonalLogoWrap>
      </button>
    );

    const hat = container.querySelector('[data-seasonal-accent="christmas"]');
    expect(hat).not.toBeNull();
    expect(hat?.getAttribute('aria-hidden')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Shop Profile & Settings/i }));
    expect(onLogoClick).toHaveBeenCalledTimes(1);
  });

  it('State 2 (Sparse / Off-Season): hides seasonal accent cleanly outside festive dates without breaking layout', () => {
    expect(getActiveSeasonalAccent(new Date('2026-07-15T12:00:00Z'), 'auto')).toBe('none');
    expect(getActiveSeasonalAccent(new Date('2026-12-28T12:00:00Z'), 'auto')).toBe('none');

    const { container } = render(
      <SeasonalLogoWrap size="sm" now={new Date('2026-07-15T12:00:00Z')} accent="auto">
        <span data-testid="brand-icon">Logo</span>
      </SeasonalLogoWrap>
    );

    expect(screen.getByTestId('brand-icon')).toBeDefined();
    expect(container.querySelector('[data-seasonal-accent]')).toBeNull();
  });

  it('State 3 (Edge-Case / Manual Override): respects explicit "christmas" or "none" overrides regardless of date', () => {
    expect(getActiveSeasonalAccent(new Date('2026-03-10T12:00:00Z'), 'christmas')).toBe('christmas');
    expect(getActiveSeasonalAccent(new Date('2026-12-25T12:00:00Z'), 'none')).toBe('none');

    const { container, rerender } = render(
      <SeasonalLogoWrap size="lg" now={new Date('2026-03-10T12:00:00Z')} accent="christmas">
        <span>Logo</span>
      </SeasonalLogoWrap>
    );
    expect(container.querySelector('[data-seasonal-accent="christmas"]')).not.toBeNull();

    rerender(
      <SeasonalLogoWrap size="lg" now={new Date('2026-12-25T12:00:00Z')} accent="none">
        <span>Logo</span>
      </SeasonalLogoWrap>
    );
    expect(container.querySelector('[data-seasonal-accent]')).toBeNull();
  });
});

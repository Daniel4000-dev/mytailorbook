import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import DeliveryFitPromptDialog from '@/components/production/DeliveryFitPromptDialog';

describe('DeliveryFitPromptDialog Component Mount Suite (Rich, Sparse, Edge-Case)', () => {
  afterEach(() => {
    cleanup();
  });

  it('Rich state: renders unified Update Fit / No, All Good CTAs and invokes callbacks cleanly', () => {
    const onDeliverWithoutChanges = vi.fn();
    const onDeliverAndUpdateFit = vi.fn();

    render(
      <DeliveryFitPromptDialog
        isOpen
        onDeliverWithoutChanges={onDeliverWithoutChanges}
        onDeliverAndUpdateFit={onDeliverAndUpdateFit}
      />
    );

    expect(screen.getByText('Any Fit Changes?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update Fit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No, All Good' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Update Fit' }));
    expect(onDeliverAndUpdateFit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'No, All Good' }));
    expect(onDeliverWithoutChanges).toHaveBeenCalledTimes(1);
  });

  it('Sparse state: renders nothing visible when closed', () => {
    render(
      <DeliveryFitPromptDialog
        isOpen={false}
        onDeliverWithoutChanges={vi.fn()}
        onDeliverAndUpdateFit={vi.fn()}
      />
    );

    expect(screen.queryByText('Any Fit Changes?')).toBeNull();
  });

  it('Edge-case state: handles async callbacks without throwing', () => {
    const asyncConfirm = vi.fn().mockResolvedValue(undefined);
    const asyncClose = vi.fn().mockResolvedValue(undefined);

    render(
      <DeliveryFitPromptDialog
        isOpen
        onDeliverWithoutChanges={asyncClose}
        onDeliverAndUpdateFit={asyncConfirm}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Update Fit' }));
    expect(asyncConfirm).toHaveBeenCalledTimes(1);
  });
});


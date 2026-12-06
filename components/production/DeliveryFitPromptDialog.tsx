'use client';

import ConfirmDialog from '@/components/ui/ConfirmDialog/ConfirmDialog';

interface DeliveryFitPromptDialogProps {
  isOpen: boolean;
  /** Called when the tailor chooses "No, All Good" — delivers the order without opening fit edits. */
  onDeliverWithoutChanges: () => void | Promise<void>;
  /** Called when the tailor chooses "Update Fit" — delivers the order and navigates to update measurements. */
  onDeliverAndUpdateFit: () => void | Promise<void>;
}

/**
 * Single source of truth for the post-fitting delivery prompt shown when moving
 * an order from Ready -> Delivered on both the Production Board and Order Detail page.
 */
export default function DeliveryFitPromptDialog({
  isOpen,
  onDeliverWithoutChanges,
  onDeliverAndUpdateFit,
}: DeliveryFitPromptDialogProps) {
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={onDeliverWithoutChanges}
      onConfirm={onDeliverAndUpdateFit}
      title="Any Fit Changes?"
      description="Did you make any final size adjustments during fitting? Save them now so their next outfit fits right away."
      confirmLabel="Update Fit"
      cancelLabel="No, All Good"
      destructive={false}
    />
  );
}


export type OfflineToastFn = (
  message: string,
  type?: 'success' | 'error' | 'info'
) => void;

export function isDeviceOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Checks if the device is currently offline before running a feature that
 * strictly requires a live server (AI Scan/Voice, Paystack Billing, Staff Invites,
 * or Login). When offline, shows a clear toast and returns `true` so the caller
 * exits cleanly without spinning or throwing.
 */
export function notifyIfOffline(
  showToast: OfflineToastFn | undefined,
  featureLabel: string,
  customHint?: string
): boolean {
  if (!isDeviceOffline()) return false;
  const message =
    customHint ||
    `${featureLabel} requires an internet connection. Please go online and try again.`;
  showToast?.(message, 'info');
  return true;
}


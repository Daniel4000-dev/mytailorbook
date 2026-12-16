/**
 * SSR-safe runtime detection for the Capacitor native Android/iOS shell.
 * Used to avoid Google Play / App Store policy issues (e.g. third-party web
 * payment gateways inside native store binaries) and embedded-WebView OAuth
 * restrictions (`403 disallowed_useragent`).
 */

interface CapacitorBridgeGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

function getCapacitorGlobal(): CapacitorBridgeGlobal | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { Capacitor?: CapacitorBridgeGlobal };
  return w.Capacitor ?? null;
}

export function isCapacitorNative(): boolean {
  try {
    const cap = getCapacitorGlobal();
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function isCapacitorAndroid(): boolean {
  try {
    const cap = getCapacitorGlobal();
    return Boolean(cap?.isNativePlatform?.()) && cap?.getPlatform?.() === 'android';
  } catch {
    return false;
  }
}

export function isCapacitorIos(): boolean {
  try {
    const cap = getCapacitorGlobal();
    return Boolean(cap?.isNativePlatform?.()) && cap?.getPlatform?.() === 'ios';
  } catch {
    return false;
  }
}

